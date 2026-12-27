import { prisma } from "./db";

export interface AuditEntry {
  userId?: string | null;
  userEmail: string;
  action: string;
  entity: string;
  entityId?: string | null;
  details?: unknown;
}

/**
 * Append an audit-trail entry. Never throws — a failure to log must not break
 * the operation being audited.
 */
export async function logAudit(entry: AuditEntry): Promise<void> {
  try {
    await prisma.auditLog.create({
      data: {
        userId: entry.userId ?? null,
        userEmail: entry.userEmail,
        action: entry.action,
        entity: entry.entity,
        entityId: entry.entityId ?? null,
        details:
          entry.details === undefined ? null : JSON.stringify(entry.details),
      },
    });
  } catch (err) {
    console.error("audit log write failed:", err);
  }
}
