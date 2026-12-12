import { and, eq } from 'drizzle-orm';
import type { NextFunction, Response } from 'express';
import { z } from 'zod';
import { db } from '../../db/index.ts';
import { documentPermissions, documents, users } from '../../db/schema.ts';
import { logAuditEvent } from '../services/auditService.ts';
import { getClientIp, type AuthRequest } from './auth.ts';

export type DocumentAccessRole = 'OWNER' | 'EDITOR' | 'VIEWER';
export type DocumentCapability = 'VIEW' | 'DOWNLOAD' | 'EDIT' | 'SHARE' | 'DELETE';

const ROLE_CAPABILITIES: Record<DocumentAccessRole, ReadonlySet<DocumentCapability>> = {
  OWNER: new Set(['VIEW', 'DOWNLOAD', 'EDIT', 'SHARE', 'DELETE']),
  EDITOR: new Set(['VIEW', 'DOWNLOAD', 'EDIT']),
  VIEWER: new Set(['VIEW', 'DOWNLOAD']),
};

const uuidSchema = z.string().uuid('Invalid document identifier.');

export interface AuthorizedDocumentContext {
  id: string;
  ownerId: string;
  ownerName: string;
  ownerEmail: string;
  title: string;
  description: string;
  originalFilename: string;
  storageKey: string;
  mimeType: string;
  fileExtension: string;
  fileSizeBytes: number;
  sha256Checksum: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface DocumentAuthRequest extends AuthRequest {
  document?: AuthorizedDocumentContext;
  documentRole?: DocumentAccessRole;
}

export function roleHasCapability(
  role: DocumentAccessRole,
  capability: DocumentCapability,
): boolean {
  return ROLE_CAPABILITIES[role].has(capability);
}

/**
 * Resource-level authorization middleware.
 * Resolves document ownership or active sharing permission exclusively from PostgreSQL
 * using the authenticated session user ID (never trusting client-supplied roles or owner IDs).
 */
export function requireDocumentAccess(requiredCapability: DocumentCapability) {
  return async (
    req: DocumentAuthRequest,
    res: Response,
    next: NextFunction,
  ): Promise<void> => {
    try {
      if (!req.user) {
        res.status(401).json({ error: 'Authentication required.' });
        return;
      }

      const rawId = req.params.id ?? req.params.documentId;
      const idCheck = uuidSchema.safeParse(rawId);
      if (!idCheck.success) {
        res.status(400).json({ error: 'Invalid document ID format.' });
        return;
      }

      const documentId = idCheck.data;
      const actorId = req.user.id;
      const ipAddress = getClientIp(req);
      const requestId = req.requestId ?? 'unknown';

      const docRows = await db
        .select({
          id: documents.id,
          ownerId: documents.ownerId,
          ownerName: users.fullName,
          ownerEmail: users.email,
          title: documents.title,
          description: documents.description,
          originalFilename: documents.originalFilename,
          storageKey: documents.storageKey,
          mimeType: documents.mimeType,
          fileExtension: documents.fileExtension,
          fileSizeBytes: documents.fileSizeBytes,
          sha256Checksum: documents.sha256Checksum,
          createdAt: documents.createdAt,
          updatedAt: documents.updatedAt,
        })
        .from(documents)
        .innerJoin(users, eq(documents.ownerId, users.id))
        .where(eq(documents.id, documentId))
        .limit(1);

      const doc = docRows[0];
      if (!doc) {
        res.status(404).json({ error: 'Document not found.' });
        return;
      }

      let resolvedRole: DocumentAccessRole | null = null;

      if (doc.ownerId === actorId) {
        resolvedRole = 'OWNER';
      } else {
        const permRows = await db
          .select({
            permission: documentPermissions.permission,
          })
          .from(documentPermissions)
          .where(
            and(
              eq(documentPermissions.documentId, doc.id),
              eq(documentPermissions.userId, actorId),
            ),
          )
          .limit(1);

        if (permRows.length > 0) {
          resolvedRole = permRows[0].permission;
        }
      }

      if (!resolvedRole) {
        await logAuditEvent({
          userId: actorId,
          actionType: 'UNAUTHORIZED_ACCESS',
          documentId: doc.id,
          requestId,
          ipAddress,
          eventDetails: {
            requiredCapability,
            method: req.method,
            path: req.originalUrl,
            reason: 'No ownership or active sharing permission',
          },
        });
        res.status(403).json({
          error: 'You do not have permission to access this document.',
        });
        return;
      }

      if (!roleHasCapability(resolvedRole, requiredCapability)) {
        await logAuditEvent({
          userId: actorId,
          actionType: 'UNAUTHORIZED_ACCESS',
          documentId: doc.id,
          requestId,
          ipAddress,
          eventDetails: {
            requiredCapability,
            resolvedRole,
            method: req.method,
            path: req.originalUrl,
            reason: 'Insufficient permission level for requested action',
          },
        });
        res.status(403).json({
          error: `Access denied: ${resolvedRole} role cannot perform this action.`,
        });
        return;
      }

      req.document = doc;
      req.documentRole = resolvedRole;
      next();
    } catch (error) {
      console.error('Authorization middleware error:', error);
      res.status(500).json({ error: 'Unable to verify document permissions.' });
    }
  };
}
