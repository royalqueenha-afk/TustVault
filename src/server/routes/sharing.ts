import { and, desc, eq } from 'drizzle-orm';
import { Router } from 'express';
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
import { logAuditEvent } from '../services/auditService.ts';

const uuidSchema = z.string().uuid('Invalid identifier format.');

const grantPermissionSchema = z.object({
  email: z
    .string()
    .trim()
    .email('Please provide a valid registered user email.')
    .max(255)
    .transform((v) => v.toLowerCase()),
  permission: z.enum(['VIEWER', 'EDITOR'], {
    error: 'Permission must be either VIEWER or EDITOR.',
  }),
});

const updatePermissionSchema = z.object({
  permission: z.enum(['VIEWER', 'EDITOR'], {
    error: 'Permission must be either VIEWER or EDITOR.',
  }),
});

const router = Router();

router.use(requireAuth);
router.use(verifyCsrfProtection);

// Overview of owned documents and their active shares (for Manage Access view)
router.get('/manage/overview', async (req: AuthRequest, res) => {
  try {
    const ownerId = req.user!.id;

    const ownedDocs = await db
      .select({
        id: documents.id,
        title: documents.title,
        originalFilename: documents.originalFilename,
        fileExtension: documents.fileExtension,
        fileSizeBytes: documents.fileSizeBytes,
        createdAt: documents.createdAt,
      })
      .from(documents)
      .where(eq(documents.ownerId, ownerId))
      .orderBy(desc(documents.createdAt));

    const perms = await db
      .select({
        id: documentPermissions.id,
        documentId: documentPermissions.documentId,
        userId: documentPermissions.userId,
        fullName: users.fullName,
        email: users.email,
        permission: documentPermissions.permission,
        createdAt: documentPermissions.createdAt,
        updatedAt: documentPermissions.updatedAt,
      })
      .from(documentPermissions)
      .innerJoin(documents, eq(documentPermissions.documentId, documents.id))
      .innerJoin(users, eq(documentPermissions.userId, users.id))
      .where(eq(documents.ownerId, ownerId))
      .orderBy(desc(documentPermissions.createdAt));

    const permsByDoc = new Map<string, typeof perms>();
    for (const perm of perms) {
      const list = permsByDoc.get(perm.documentId) ?? [];
      list.push(perm);
      permsByDoc.set(perm.documentId, list);
    }

    res.status(200).json({
      documents: ownedDocs.map((doc) => ({
        ...doc,
        collaborators: permsByDoc.get(doc.id) ?? [],
      })),
    });
  } catch (error) {
    console.error('Failed to load sharing overview:', error);
    res.status(500).json({ error: 'Unable to load sharing permissions.' });
  }
});

// List collaborators with active access to a specific document (OWNER only)
router.get(
  '/:id/permissions',
  requireDocumentAccess('SHARE'),
  async (req: DocumentAuthRequest, res) => {
    try {
      const doc = req.document!;

      const collaborators = await db
        .select({
          id: documentPermissions.id,
          documentId: documentPermissions.documentId,
          userId: documentPermissions.userId,
          fullName: users.fullName,
          email: users.email,
          permission: documentPermissions.permission,
          grantedBy: documentPermissions.grantedBy,
          createdAt: documentPermissions.createdAt,
          updatedAt: documentPermissions.updatedAt,
        })
        .from(documentPermissions)
        .innerJoin(users, eq(documentPermissions.userId, users.id))
        .where(eq(documentPermissions.documentId, doc.id))
        .orderBy(desc(documentPermissions.createdAt));

      res.status(200).json({ permissions: collaborators });
    } catch (error) {
      console.error('Failed to fetch document permissions:', error);
      res.status(500).json({ error: 'Unable to fetch collaborators.' });
    }
  },
);

// Share document with a registered user (OWNER only)
router.post(
  '/:id/permissions',
  requireDocumentAccess('SHARE'),
  async (req: DocumentAuthRequest, res) => {
    try {
      const doc = req.document!;
      const actor = req.user!;

      const parsed = grantPermissionSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: parsed.error.issues[0]?.message ?? 'Invalid sharing request.',
        });
        return;
      }

      const { email, permission } = parsed.data;

      const targetUsers = await db
        .select({
          id: users.id,
          fullName: users.fullName,
          email: users.email,
        })
        .from(users)
        .where(eq(users.email, email))
        .limit(1);

      const targetUser = targetUsers[0];
      if (!targetUser) {
        res.status(404).json({
          error: 'No registered user found with that email address.',
        });
        return;
      }

      if (targetUser.id === doc.ownerId) {
        res.status(400).json({
          error: 'Document owner already has full access.',
        });
        return;
      }

      const existing = await db
        .select({ id: documentPermissions.id })
        .from(documentPermissions)
        .where(
          and(
            eq(documentPermissions.documentId, doc.id),
            eq(documentPermissions.userId, targetUser.id),
          ),
        )
        .limit(1);

      if (existing.length > 0) {
        res.status(409).json({
          error: 'This user already has access. Update their permission instead.',
        });
        return;
      }

      const [created] = await db
        .insert(documentPermissions)
        .values({
          documentId: doc.id,
          userId: targetUser.id,
          permission,
          grantedBy: actor.id,
        })
        .returning({
          id: documentPermissions.id,
          documentId: documentPermissions.documentId,
          userId: documentPermissions.userId,
          permission: documentPermissions.permission,
          grantedBy: documentPermissions.grantedBy,
          createdAt: documentPermissions.createdAt,
          updatedAt: documentPermissions.updatedAt,
        });

      await logAuditEvent({
        userId: actor.id,
        actionType: 'DOC_SHARE',
        documentId: doc.id,
        requestId: req.requestId ?? 'unknown',
        ipAddress: getClientIp(req),
        eventDetails: {
          recipientUserId: targetUser.id,
          recipientEmail: targetUser.email,
          permission,
        },
      });

      res.status(201).json({
        permission: {
          ...created,
          fullName: targetUser.fullName,
          email: targetUser.email,
        },
      });
    } catch (error) {
      console.error('Failed to share document:', error);
      res.status(500).json({ error: 'Unable to share document.' });
    }
  },
);

// Update a collaborator's permission level (OWNER only)
router.patch(
  '/:id/permissions/:permissionId',
  requireDocumentAccess('SHARE'),
  async (req: DocumentAuthRequest, res) => {
    try {
      const doc = req.document!;
      const actor = req.user!;

      const permIdCheck = uuidSchema.safeParse(req.params.permissionId);
      if (!permIdCheck.success) {
        res.status(400).json({ error: 'Invalid permission identifier.' });
        return;
      }

      const parsed = updatePermissionSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: parsed.error.issues[0]?.message ?? 'Invalid permission update.',
        });
        return;
      }

      const existingRows = await db
        .select({
          id: documentPermissions.id,
          userId: documentPermissions.userId,
          permission: documentPermissions.permission,
          email: users.email,
          fullName: users.fullName,
        })
        .from(documentPermissions)
        .innerJoin(users, eq(documentPermissions.userId, users.id))
        .where(
          and(
            eq(documentPermissions.id, permIdCheck.data),
            eq(documentPermissions.documentId, doc.id),
          ),
        )
        .limit(1);

      const existing = existingRows[0];
      if (!existing) {
        res.status(404).json({ error: 'Permission record not found for this document.' });
        return;
      }

      const [updated] = await db
        .update(documentPermissions)
        .set({
          permission: parsed.data.permission,
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(documentPermissions.id, existing.id),
            eq(documentPermissions.documentId, doc.id),
          ),
        )
        .returning({
          id: documentPermissions.id,
          documentId: documentPermissions.documentId,
          userId: documentPermissions.userId,
          permission: documentPermissions.permission,
          grantedBy: documentPermissions.grantedBy,
          createdAt: documentPermissions.createdAt,
          updatedAt: documentPermissions.updatedAt,
        });

      await logAuditEvent({
        userId: actor.id,
        actionType: 'PERMISSION_UPDATE',
        documentId: doc.id,
        requestId: req.requestId ?? 'unknown',
        ipAddress: getClientIp(req),
        eventDetails: {
          recipientUserId: existing.userId,
          recipientEmail: existing.email,
          previousPermission: existing.permission,
          newPermission: updated.permission,
        },
      });

      res.status(200).json({
        permission: {
          ...updated,
          fullName: existing.fullName,
          email: existing.email,
        },
      });
    } catch (error) {
      console.error('Failed to update permission:', error);
      res.status(500).json({ error: 'Unable to update permission.' });
    }
  },
);

// Revoke collaborator access immediately (OWNER only)
router.delete(
  '/:id/permissions/:permissionId',
  requireDocumentAccess('SHARE'),
  async (req: DocumentAuthRequest, res) => {
    try {
      const doc = req.document!;
      const actor = req.user!;

      const permIdCheck = uuidSchema.safeParse(req.params.permissionId);
      if (!permIdCheck.success) {
        res.status(400).json({ error: 'Invalid permission identifier.' });
        return;
      }

      const existingRows = await db
        .select({
          id: documentPermissions.id,
          userId: documentPermissions.userId,
          permission: documentPermissions.permission,
          email: users.email,
        })
        .from(documentPermissions)
        .innerJoin(users, eq(documentPermissions.userId, users.id))
        .where(
          and(
            eq(documentPermissions.id, permIdCheck.data),
            eq(documentPermissions.documentId, doc.id),
          ),
        )
        .limit(1);

      const existing = existingRows[0];
      if (!existing) {
        res.status(404).json({ error: 'Permission record not found for this document.' });
        return;
      }

      await db
        .delete(documentPermissions)
        .where(
          and(
            eq(documentPermissions.id, existing.id),
            eq(documentPermissions.documentId, doc.id),
          ),
        );

      await logAuditEvent({
        userId: actor.id,
        actionType: 'ACCESS_REVOKE',
        documentId: doc.id,
        requestId: req.requestId ?? 'unknown',
        ipAddress: getClientIp(req),
        eventDetails: {
          revokedUserId: existing.userId,
          revokedEmail: existing.email,
          previousPermission: existing.permission,
        },
      });

      res.status(200).json({ message: 'Access revoked successfully.' });
    } catch (error) {
      console.error('Failed to revoke permission:', error);
      res.status(500).json({ error: 'Unable to revoke access.' });
    }
  },
);

export default router;
