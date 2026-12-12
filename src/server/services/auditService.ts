import { db } from '../../db/index.ts';
import { auditLogs } from '../../db/schema.ts';

export interface AuditEventInput {
  userId: string | null;
  actionType: string;
  documentId?: string | null;
  requestId: string;
  ipAddress?: string | null;
  eventDetails?: Record<string, unknown>;
}

export async function logAuditEvent(input: AuditEventInput): Promise<void> {
  try {
    await db.insert(auditLogs).values({
      userId: input.userId,
      actionType: input.actionType,
      documentId: input.documentId ?? null,
      requestId: input.requestId,
      ipAddress: input.ipAddress ?? null,
      eventDetails: input.eventDetails ?? {},
    });
  } catch (error) {
    console.error('Failed to record audit event:', error);
  }
}
