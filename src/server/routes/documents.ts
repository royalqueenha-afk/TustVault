import fs from 'fs';
import { and, desc, eq, ilike, or } from 'drizzle-orm';
import { Router, type NextFunction, type Response } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { db } from '../../db/index.ts';
import { documentPermissions, documents, users } from '../../db/schema.ts';
import {
  getClientIp,
  requireAuth,
  verifyCsrfProtection,
  type AuthRequest,
} from '../middleware/auth.ts';
import {
  requireDocumentAccess,
  type DocumentAuthRequest,
} from '../middleware/authorize.ts';
import { createRateLimiter } from '../middleware/rateLimit.ts';
import { logAuditEvent } from '../services/auditService.ts';
import {
  deletePrivateFile,
  MAX_FILE_SIZE_BYTES,
  resolveSafeVaultPath,
  savePrivateFile,
  validateUploadedFile,
} from '../services/storageService.ts';

const uploadMetadataSchema = z.object({
  title: z
    .string()
    .trim()
    .min(1, 'Document title is required.')
    .max(200, 'Title must not exceed 200 characters.')
    .optional(),
  description: z
    .string()
    .trim()
    .max(2000, 'Description must not exceed 2000 characters.')
    .optional(),
});

const updateDocumentSchema = z.object({
  title: z
    .string()
    .trim()
    .min(1, 'Document title cannot be empty.')
    .max(200, 'Title must not exceed 200 characters.'),
  description: z
    .string()
    .trim()
    .max(2000, 'Description must not exceed 2000 characters.')
    .default(''),
});

const uploadRateLimiter = createRateLimiter({
  name: 'upload',
  windowMs: 10 * 60 * 1000,
  maxRequests: 40,
  message: 'Upload limit reached. Please wait before uploading more files.',
});

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_FILE_SIZE_BYTES,
    files: 1,
    fields: 5,
  },
});

function handleUploadMiddleware(
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): void {
  upload.single('file')(req, res, (err: unknown) => {
    if (!err) {
      next();
      return;
    }
    if (err instanceof multer.MulterError) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        res.status(413).json({
          error: `File exceeds the maximum allowed size of ${MAX_FILE_SIZE_BYTES / (1024 * 1024)} MB.`,
        });
        return;
      }
      res.status(400).json({ error: `Upload error: ${err.message}` });
      return;
    }
    res.status(400).json({ error: 'Unable to process file upload.' });
  });
}

const router = Router();

router.use(requireAuth);
router.use(verifyCsrfProtection);

// List current user's owned documents (with search & file type filter)
router.get('/', async (req: AuthRequest, res) => {
  try {
    const userId = req.user!.id;
    const rawSearch = typeof req.query.search === 'string' ? req.query.search.trim() : '';
    const rawType = typeof req.query.type === 'string' ? req.query.type.trim().toLowerCase() : '';

    const conditions = [eq(documents.ownerId, userId)];

    if (rawType && ['pdf', 'docx', 'jpg', 'png'].includes(rawType)) {
      conditions.push(eq(documents.fileExtension, rawType));
    }

    if (rawSearch.length > 0) {
      const escaped = rawSearch.slice(0, 100).replace(/[%_\\]/g, '\\$&');
      const pattern = `%${escaped}%`;
      conditions.push(
        or(
          ilike(documents.title, pattern),
          ilike(documents.originalFilename, pattern),
          ilike(documents.description, pattern),
        )!,
      );
    }

    const rows = await db
      .select({
        id: documents.id,
        ownerId: documents.ownerId,
        title: documents.title,
        description: documents.description,
        originalFilename: documents.originalFilename,
        mimeType: documents.mimeType,
        fileExtension: documents.fileExtension,
        fileSizeBytes: documents.fileSizeBytes,
        sha256Checksum: documents.sha256Checksum,
        createdAt: documents.createdAt,
        updatedAt: documents.updatedAt,
      })
      .from(documents)
      .where(and(...conditions))
      .orderBy(desc(documents.createdAt));

    res.status(200).json({
      documents: rows.map((doc) => ({ ...doc, accessRole: 'OWNER' })),
    });
  } catch (error) {
    console.error('Failed to list documents:', error);
    res.status(500).json({ error: 'Unable to load documents.' });
  }
});

// List documents shared WITH the current authenticated user
router.get('/shared', async (req: AuthRequest, res) => {
  try {
    const userId = req.user!.id;
    const rawSearch = typeof req.query.search === 'string' ? req.query.search.trim() : '';
    const rawType = typeof req.query.type === 'string' ? req.query.type.trim().toLowerCase() : '';

    const conditions = [eq(documentPermissions.userId, userId)];

    if (rawType && ['pdf', 'docx', 'jpg', 'png'].includes(rawType)) {
      conditions.push(eq(documents.fileExtension, rawType));
    }

    if (rawSearch.length > 0) {
      const escaped = rawSearch.slice(0, 100).replace(/[%_\\]/g, '\\$&');
      const pattern = `%${escaped}%`;
      conditions.push(
        or(
          ilike(documents.title, pattern),
          ilike(documents.originalFilename, pattern),
          ilike(users.fullName, pattern),
          ilike(users.email, pattern),
        )!,
      );
    }

    const rows = await db
      .select({
        id: documents.id,
        ownerId: documents.ownerId,
        ownerName: users.fullName,
        ownerEmail: users.email,
        title: documents.title,
        description: documents.description,
        originalFilename: documents.originalFilename,
        mimeType: documents.mimeType,
        fileExtension: documents.fileExtension,
        fileSizeBytes: documents.fileSizeBytes,
        sha256Checksum: documents.sha256Checksum,
        accessRole: documentPermissions.permission,
        sharedAt: documentPermissions.createdAt,
        createdAt: documents.createdAt,
        updatedAt: documents.updatedAt,
      })
      .from(documentPermissions)
      .innerJoin(documents, eq(documentPermissions.documentId, documents.id))
      .innerJoin(users, eq(documents.ownerId, users.id))
      .where(and(...conditions))
      .orderBy(desc(documentPermissions.createdAt));

    res.status(200).json({ documents: rows });
  } catch (error) {
    console.error('Failed to list shared documents:', error);
    res.status(500).json({ error: 'Unable to load shared documents.' });
  }
});

// Upload a new document to private storage
router.post('/', uploadRateLimiter, handleUploadMiddleware, async (req: AuthRequest, res) => {
  let savedStorageKey: string | null = null;
  try {
    if (!req.file) {
      res.status(400).json({ error: 'Please select a file to upload.' });
      return;
    }

    const metaParsed = uploadMetadataSchema.safeParse({
      title: typeof req.body?.title === 'string' ? req.body.title : undefined,
      description: typeof req.body?.description === 'string' ? req.body.description : undefined,
    });
    if (!metaParsed.success) {
      res.status(400).json({
        error: metaParsed.error.issues[0]?.message ?? 'Invalid document metadata.',
      });
      return;
    }

    const validation = validateUploadedFile(
      req.file.originalname,
      req.file.mimetype,
      req.file.buffer,
    );
    if (!validation.valid) {
      await logAuditEvent({
        userId: req.user!.id,
        actionType: 'DOC_UPLOAD_REJECTED',
        requestId: req.requestId ?? 'unknown',
        ipAddress: getClientIp(req),
        eventDetails: {
          filename: req.file.originalname.slice(0, 120),
          declaredMime: req.file.mimetype.slice(0, 120),
          reason: validation.error,
        },
      });
      res.status(400).json({ error: validation.error });
      return;
    }

    savedStorageKey = savePrivateFile(req.file.buffer, validation.extension);

    const derivedTitle =
      metaParsed.data.title && metaParsed.data.title.length > 0
        ? metaParsed.data.title
        : validation.sanitizedFilename.replace(/\.[^/.]+$/, '').slice(0, 200) ||
          validation.sanitizedFilename;

    const [created] = await db
      .insert(documents)
      .values({
        ownerId: req.user!.id,
        title: derivedTitle,
        description: metaParsed.data.description ?? '',
        originalFilename: validation.sanitizedFilename,
        storageKey: savedStorageKey,
        mimeType: validation.canonicalMimeType,
        fileExtension: validation.extension,
        fileSizeBytes: req.file.buffer.length,
        sha256Checksum: validation.sha256Checksum,
      })
      .returning({
        id: documents.id,
        ownerId: documents.ownerId,
        title: documents.title,
        description: documents.description,
        originalFilename: documents.originalFilename,
        mimeType: documents.mimeType,
        fileExtension: documents.fileExtension,
        fileSizeBytes: documents.fileSizeBytes,
        sha256Checksum: documents.sha256Checksum,
        createdAt: documents.createdAt,
        updatedAt: documents.updatedAt,
      });

    await logAuditEvent({
      userId: req.user!.id,
      actionType: 'DOC_UPLOAD',
      documentId: created.id,
      requestId: req.requestId ?? 'unknown',
      ipAddress: getClientIp(req),
      eventDetails: {
        filename: created.originalFilename,
        fileExtension: created.fileExtension,
        fileSizeBytes: created.fileSizeBytes,
      },
    });

    res.status(201).json({
      document: { ...created, accessRole: 'OWNER' },
    });
  } catch (error) {
    if (savedStorageKey) {
      deletePrivateFile(savedStorageKey);
    }
    console.error('Document upload error:', error);
    res.status(500).json({ error: 'Document upload failed.' });
  }
});

// Get document metadata by ID (OWNER, EDITOR, or VIEWER)
router.get('/:id', requireDocumentAccess('VIEW'), (req: DocumentAuthRequest, res) => {
  const doc = req.document!;
  res.status(200).json({
    document: {
      id: doc.id,
      ownerId: doc.ownerId,
      ownerName: doc.ownerName,
      ownerEmail: doc.ownerEmail,
      title: doc.title,
      description: doc.description,
      originalFilename: doc.originalFilename,
      mimeType: doc.mimeType,
      fileExtension: doc.fileExtension,
      fileSizeBytes: doc.fileSizeBytes,
      sha256Checksum: doc.sha256Checksum,
      createdAt: doc.createdAt,
      updatedAt: doc.updatedAt,
      accessRole: req.documentRole!,
    },
  });
});

// Update document title/description (OWNER or EDITOR only; VIEWER blocked with 403)
router.patch('/:id', requireDocumentAccess('EDIT'), async (req: DocumentAuthRequest, res) => {
  try {
    const doc = req.document!;
    const bodyParsed = updateDocumentSchema.safeParse(req.body);
    if (!bodyParsed.success) {
      res.status(400).json({
        error: bodyParsed.error.issues[0]?.message ?? 'Invalid document update payload.',
      });
      return;
    }

    const [updated] = await db
      .update(documents)
      .set({
        title: bodyParsed.data.title,
        description: bodyParsed.data.description,
        updatedAt: new Date(),
      })
      .where(eq(documents.id, doc.id))
      .returning({
        id: documents.id,
        ownerId: documents.ownerId,
        title: documents.title,
        description: documents.description,
        originalFilename: documents.originalFilename,
        mimeType: documents.mimeType,
        fileExtension: documents.fileExtension,
        fileSizeBytes: documents.fileSizeBytes,
        sha256Checksum: documents.sha256Checksum,
        createdAt: documents.createdAt,
        updatedAt: documents.updatedAt,
      });

    await logAuditEvent({
      userId: req.user!.id,
      actionType: 'DOC_UPDATE',
      documentId: updated.id,
      requestId: req.requestId ?? 'unknown',
      ipAddress: getClientIp(req),
      eventDetails: {
        role: req.documentRole,
        title: updated.title,
      },
    });

    res.status(200).json({
      document: {
        ...updated,
        ownerName: doc.ownerName,
        ownerEmail: doc.ownerEmail,
        accessRole: req.documentRole!,
      },
    });
  } catch (error) {
    console.error('Failed to update document:', error);
    res.status(500).json({ error: 'Unable to update document.' });
  }
});

// Download document file from private vault storage (OWNER, EDITOR, or VIEWER)
router.get(
  '/:id/download',
  requireDocumentAccess('DOWNLOAD'),
  async (req: DocumentAuthRequest, res) => {
    try {
      const doc = req.document!;
      const filePath = resolveSafeVaultPath(doc.storageKey);
      if (!filePath || !fs.existsSync(filePath)) {
        res.status(404).json({ error: 'Stored file could not be located.' });
        return;
      }

      await logAuditEvent({
        userId: req.user!.id,
        actionType: 'DOC_DOWNLOAD',
        documentId: doc.id,
        requestId: req.requestId ?? 'unknown',
        ipAddress: getClientIp(req),
        eventDetails: {
          filename: doc.originalFilename,
          role: req.documentRole,
        },
      });

      const safeHeaderName = doc.originalFilename.replace(/["\r\n]/g, '_');
      res.setHeader('Content-Type', doc.mimeType);
      res.setHeader('Content-Disposition', `attachment; filename="${safeHeaderName}"`);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Cache-Control', 'private, no-store, max-age=0');

      const stream = fs.createReadStream(filePath);
      stream.pipe(res);
    } catch (error) {
      console.error('Document download error:', error);
      res.status(500).json({ error: 'Unable to download document.' });
    }
  },
);

// Delete owned document (OWNER only; EDITOR and VIEWER blocked with 403)
router.delete(
  '/:id',
  requireDocumentAccess('DELETE'),
  async (req: DocumentAuthRequest, res) => {
    try {
      const doc = req.document!;

      await db.delete(documents).where(eq(documents.id, doc.id));
      deletePrivateFile(doc.storageKey);

      await logAuditEvent({
        userId: req.user!.id,
        actionType: 'DOC_DELETE',
        documentId: null,
        requestId: req.requestId ?? 'unknown',
        ipAddress: getClientIp(req),
        eventDetails: {
          deletedDocumentId: doc.id,
          filename: doc.originalFilename,
        },
      });

      res.status(200).json({ message: 'Document deleted successfully.' });
    } catch (error) {
      console.error('Document delete error:', error);
      res.status(500).json({ error: 'Unable to delete document.' });
    }
  },
);

export default router;
