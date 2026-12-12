import { and, desc, eq, ilike, or, sql } from 'drizzle-orm';
import { Router } from 'express';
import { db } from '../../db/index.ts';
import { auditLogs, documents, users } from '../../db/schema.ts';
import {
  getClientIp,
  requireAdmin,
  requireAuth,
  verifyCsrfProtection,
  type AuthRequest,
} from '../middleware/auth.ts';
import { logAuditEvent } from '../services/auditService.ts';

const router = Router();

router.use(requireAuth);
router.use(verifyCsrfProtection);

// Admin-only append-only audit log viewer
router.get('/', requireAdmin, async (req: AuthRequest, res) => {
  try {
    const rawAction =
      typeof req.query.actionType === 'string' ? req.query.actionType.trim().toUpperCase() : '';
    const rawSearch = typeof req.query.search === 'string' ? req.query.search.trim() : '';
    const limitParam = Number.parseInt(String(req.query.limit ?? '100'), 10);
    const offsetParam = Number.parseInt(String(req.query.offset ?? '0'), 10);

    const limit = Number.isFinite(limitParam) ? Math.min(Math.max(limitParam, 1), 250) : 100;
    const offset = Number.isFinite(offsetParam) ? Math.max(offsetParam, 0) : 0;

    const conditions = [];
    if (rawAction && rawAction !== 'ALL') {
      conditions.push(eq(auditLogs.actionType, rawAction));
    }
    if (rawSearch.length > 0) {
      const escaped = rawSearch.slice(0, 100).replace(/[%_\\]/g, '\\$&');
      const pattern = `%${escaped}%`;
      conditions.push(
        or(
          ilike(auditLogs.actionType, pattern),
          ilike(auditLogs.requestId, pattern),
          ilike(users.email, pattern),
          ilike(users.fullName, pattern),
          sql`CAST(${auditLogs.eventDetails} AS TEXT) ILIKE ${pattern}`,
        )!,
      );
    }

    const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

    const logs = await db
      .select({
        id: auditLogs.id,
        userId: auditLogs.userId,
        actorName: users.fullName,
        actorEmail: users.email,
        actionType: auditLogs.actionType,
        documentId: auditLogs.documentId,
        documentTitle: documents.title,
        requestId: auditLogs.requestId,
        ipAddress: auditLogs.ipAddress,
        eventDetails: auditLogs.eventDetails,
        createdAt: auditLogs.createdAt,
      })
      .from(auditLogs)
      .leftJoin(users, eq(auditLogs.userId, users.id))
      .leftJoin(documents, eq(auditLogs.documentId, documents.id))
      .where(whereClause)
      .orderBy(desc(auditLogs.createdAt), desc(auditLogs.id))
      .limit(limit)
      .offset(offset);

    const [{ totalCount }] = await db
      .select({ totalCount: sql<number>`count(*)::int` })
      .from(auditLogs)
      .leftJoin(users, eq(auditLogs.userId, users.id))
      .where(whereClause);

    res.status(200).json({
      logs,
      total: totalCount ?? 0,
      limit,
      offset,
    });
  } catch (error) {
    console.error('Failed to load audit logs:', error);
    res.status(500).json({ error: 'Unable to retrieve audit logs.' });
  }
});

// Explicit immutability enforcement: deny any create/update/delete attempts via API
const rejectTampering = async (req: AuthRequest, res: import('express').Response) => {
  await logAuditEvent({
    userId: req.user?.id ?? null,
    actionType: 'UNAUTHORIZED_ACCESS',
    requestId: req.requestId ?? 'unknown',
    ipAddress: getClientIp(req),
    eventDetails: {
      reason: 'Attempted modification or deletion of immutable audit logs',
      method: req.method,
      path: req.originalUrl,
    },
  });
  res.status(403).json({
    error: 'Audit logs are append-only and cannot be modified or deleted.',
  });
};

router.post('/', rejectTampering);
router.put('/', rejectTampering);
router.patch('/', rejectTampering);
router.delete('/', rejectTampering);
router.put('/:id', rejectTampering);
router.patch('/:id', rejectTampering);
router.delete('/:id', rejectTampering);

export default router;
