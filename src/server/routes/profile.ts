import bcrypt from 'bcrypt';
import { and, desc, eq, ne, sql } from 'drizzle-orm';
import { Router } from 'express';
import { z } from 'zod';
import { db } from '../../db/index.ts';
import {
  auditLogs,
  documentPermissions,
  documents,
  sessions,
  users,
} from '../../db/schema.ts';
import {
  getClientIp,
  requireAuth,
  verifyCsrfProtection,
  type AuthRequest,
} from '../middleware/auth.ts';
import { logAuditEvent } from '../services/auditService.ts';

const STORAGE_QUOTA_BYTES = 100 * 1024 * 1024; // 100 MB per user
const BCRYPT_ROUNDS = 12;

const updateProfileSchema = z.object({
  fullName: z
    .string()
    .trim()
    .min(2, 'Full name must be at least 2 characters.')
    .max(120, 'Full name must not exceed 120 characters.'),
});

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, 'Current password is required.').max(128),
  newPassword: z
    .string()
    .min(8, 'New password must be at least 8 characters long.')
    .max(128, 'New password must not exceed 128 characters.')
    .regex(/[A-Z]/, 'New password must include at least one uppercase letter.')
    .regex(/[a-z]/, 'New password must include at least one lowercase letter.')
    .regex(/[0-9]/, 'New password must include at least one number.'),
});

const router = Router();

router.use(requireAuth);
router.use(verifyCsrfProtection);

// Dashboard metrics & recent activity for the authenticated user
router.get('/dashboard', async (req: AuthRequest, res) => {
  try {
    const userId = req.user!.id;

    const [ownedStats] = await db
      .select({
        totalUploaded: sql<number>`count(*)::int`,
        storageUsedBytes: sql<number>`coalesce(sum(${documents.fileSizeBytes}), 0)::bigint`,
      })
      .from(documents)
      .where(eq(documents.ownerId, userId));

    const [sharedStats] = await db
      .select({
        sharedDocumentsCount: sql<number>`count(distinct ${documentPermissions.documentId})::int`,
        activeGrantsCount: sql<number>`count(*)::int`,
      })
      .from(documentPermissions)
      .innerJoin(documents, eq(documentPermissions.documentId, documents.id))
      .where(eq(documents.ownerId, userId));

    const [receivedStats] = await db
      .select({
        receivedDocumentsCount: sql<number>`count(*)::int`,
      })
      .from(documentPermissions)
      .where(eq(documentPermissions.userId, userId));

    const recentActivities = await db
      .select({
        id: auditLogs.id,
        actionType: auditLogs.actionType,
        documentId: auditLogs.documentId,
        documentTitle: documents.title,
        requestId: auditLogs.requestId,
        eventDetails: auditLogs.eventDetails,
        createdAt: auditLogs.createdAt,
      })
      .from(auditLogs)
      .leftJoin(documents, eq(auditLogs.documentId, documents.id))
      .where(eq(auditLogs.userId, userId))
      .orderBy(desc(auditLogs.createdAt), desc(auditLogs.id))
      .limit(10);

    res.status(200).json({
      stats: {
        totalUploadedDocuments: Number(ownedStats?.totalUploaded ?? 0),
        sharedDocuments: Number(sharedStats?.sharedDocumentsCount ?? 0),
        activeCollaboratorGrants: Number(sharedStats?.activeGrantsCount ?? 0),
        receivedDocuments: Number(receivedStats?.receivedDocumentsCount ?? 0),
        storageUsedBytes: Number(ownedStats?.storageUsedBytes ?? 0),
        storageQuotaBytes: STORAGE_QUOTA_BYTES,
      },
      recentActivities,
    });
  } catch (error) {
    console.error('Failed to load dashboard metrics:', error);
    res.status(500).json({ error: 'Unable to load dashboard summary.' });
  }
});

// User profile + storage & active session summary
router.get('/', async (req: AuthRequest, res) => {
  try {
    const userId = req.user!.id;

    const [storageStats] = await db
      .select({
        totalDocuments: sql<number>`count(*)::int`,
        storageUsedBytes: sql<number>`coalesce(sum(${documents.fileSizeBytes}), 0)::bigint`,
      })
      .from(documents)
      .where(eq(documents.ownerId, userId));

    const [sessionStats] = await db
      .select({
        activeSessions: sql<number>`count(*)::int`,
      })
      .from(sessions)
      .where(eq(sessions.userId, userId));

    res.status(200).json({
      user: req.user,
      metrics: {
        totalDocuments: Number(storageStats?.totalDocuments ?? 0),
        storageUsedBytes: Number(storageStats?.storageUsedBytes ?? 0),
        storageQuotaBytes: STORAGE_QUOTA_BYTES,
        activeSessions: Number(sessionStats?.activeSessions ?? 0),
      },
    });
  } catch (error) {
    console.error('Failed to load profile:', error);
    res.status(500).json({ error: 'Unable to load profile.' });
  }
});

// Update profile display name (role changes are strictly forbidden here)
router.patch('/', async (req: AuthRequest, res) => {
  try {
    const parsed = updateProfileSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message ?? 'Invalid profile input.',
      });
      return;
    }

    const [updated] = await db
      .update(users)
      .set({
        fullName: parsed.data.fullName,
        updatedAt: new Date(),
      })
      .where(eq(users.id, req.user!.id))
      .returning({
        id: users.id,
        fullName: users.fullName,
        email: users.email,
        role: users.role,
        createdAt: users.createdAt,
        updatedAt: users.updatedAt,
      });

    await logAuditEvent({
      userId: updated.id,
      actionType: 'PROFILE_UPDATE',
      requestId: req.requestId ?? 'unknown',
      ipAddress: getClientIp(req),
      eventDetails: { fullName: updated.fullName },
    });

    res.status(200).json({ user: updated });
  } catch (error) {
    console.error('Failed to update profile:', error);
    res.status(500).json({ error: 'Unable to update profile.' });
  }
});

// Change password and revoke other active sessions
router.post('/change-password', async (req: AuthRequest, res) => {
  try {
    const parsed = changePasswordSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message ?? 'Invalid password input.',
      });
      return;
    }

    const userRows = await db
      .select({
        id: users.id,
        passwordHash: users.passwordHash,
      })
      .from(users)
      .where(eq(users.id, req.user!.id))
      .limit(1);

    const userRecord = userRows[0];
    if (!userRecord || !userRecord.passwordHash) {
      res.status(400).json({ error: 'Password change is unavailable for this account.' });
      return;
    }

    const validCurrent = await bcrypt.compare(
      parsed.data.currentPassword,
      userRecord.passwordHash,
    );
    if (!validCurrent) {
      res.status(401).json({ error: 'Current password is incorrect.' });
      return;
    }

    const newHash = await bcrypt.hash(parsed.data.newPassword, BCRYPT_ROUNDS);
    await db
      .update(users)
      .set({
        passwordHash: newHash,
        updatedAt: new Date(),
      })
      .where(eq(users.id, userRecord.id));

    if (req.sessionTokenHash) {
      await db
        .delete(sessions)
        .where(
          and(
            eq(sessions.userId, userRecord.id),
            ne(sessions.tokenHash, req.sessionTokenHash),
          ),
        );
    }

    await logAuditEvent({
      userId: userRecord.id,
      actionType: 'PASSWORD_CHANGE',
      requestId: req.requestId ?? 'unknown',
      ipAddress: getClientIp(req),
    });

    res.status(200).json({ message: 'Password updated successfully.' });
  } catch (error) {
    console.error('Password change error:', error);
    res.status(500).json({ error: 'Unable to update password.' });
  }
});

export default router;
