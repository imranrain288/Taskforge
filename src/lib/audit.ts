import { db } from "@/lib/db";

export interface LogAuditParams {
  organizationId?: string | null;
  userId: string;
  action:
    | "USER_ROLE_CHANGED"
    | "MEMBER_REMOVED"
    | "MEMBER_INVITED"
    | "PROJECT_CREATED"
    | "PROJECT_ARCHIVED"
    | "PROJECT_DELETED"
    | "DATA_EXPORTED"
    | "DATA_IMPORTED"
    | "2FA_ENABLED"
    | "2FA_DISABLED"
    | "BACKUP_CODES_REGENERATED"
    | "API_TOKEN_CREATED"
    | "API_TOKEN_REVOKED";
  entityType: "USER" | "PROJECT" | "WORKSPACE" | "SECURITY" | "API_TOKEN";
  entityId?: string | null;
  details?: string | null;
  metadata?: Record<string, unknown> | null;
  ipAddress?: string | null;
  userAgent?: string | null;
}

/**
 * Persists an immutable audit log entry for security and compliance.
 */
export async function logAuditEvent({
  organizationId,
  userId,
  action,
  entityType,
  entityId,
  details,
  metadata,
  ipAddress,
  userAgent,
}: LogAuditParams): Promise<void> {
  try {
    await db.auditLog.create({
      data: {
        organizationId: organizationId || null,
        userId,
        action,
        entityType,
        entityId: entityId || null,
        details: details || null,
        metadata: (metadata as any) || null,
        ipAddress: ipAddress || null,
        userAgent: userAgent ? userAgent.slice(0, 300) : null,
      },
    });
  } catch (err) {
    console.error("[logAuditEvent error]", err);
  }
}

