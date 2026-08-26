import { Prisma, SecuritySeverity } from "@prisma/client";
import { prisma } from "../config/prisma";
import { logger } from "../config/logger";

export interface AuditLogInput {
  actorUserId?: string | null;
  actorRole?: string | null;
  action: string;
  entityType?: string;
  entityId?: string;
  oldValue?: unknown;
  newValue?: unknown;
  reason?: string;
  ipAddress?: string | null;
  userAgent?: string | null;
}

/**
 * Writes one append-only audit row. Accepts an optional Prisma transaction
 * client so the audit write can be part of the SAME database transaction as
 * the business change it's recording (e.g. dues update + audit row commit
 * or roll back together — an audited action that "half happened" is worse
 * than useless).
 *
 * Never pass passwords, tokens, or secrets in oldValue/newValue — this
 * function does not scrub them; callers are responsible (see each
 * service's use of this function for what's actually recorded).
 */
export async function logAudit(
  input: AuditLogInput,
  tx: Prisma.TransactionClient | typeof prisma = prisma
): Promise<void> {
  try {
    await tx.auditLog.create({
      data: {
        actorUserId: input.actorUserId ?? null,
        actorRole: input.actorRole ?? null,
        action: input.action,
        entityType: input.entityType,
        entityId: input.entityId,
        oldValue: input.oldValue as Prisma.InputJsonValue,
        newValue: input.newValue as Prisma.InputJsonValue,
        reason: input.reason,
        ipAddress: input.ipAddress,
        userAgent: input.userAgent,
      },
    });
  } catch (err) {
    // An audit-log failure must never take down the primary action, but it
    // must be LOUD in the logs — this is a compliance-relevant gap.
    logger.error({ err, input }, "FAILED TO WRITE AUDIT LOG");
  }
}

export interface SecurityEventInput {
  eventType: string;
  severity?: SecuritySeverity;
  actorUserId?: string | null;
  ipAddress?: string | null;
  details?: unknown;
}

export async function logSecurityEvent(input: SecurityEventInput): Promise<void> {
  try {
    await prisma.securityEvent.create({
      data: {
        eventType: input.eventType,
        severity: input.severity ?? "LOW",
        actorUserId: input.actorUserId ?? null,
        ipAddress: input.ipAddress ?? null,
        details: input.details as Prisma.InputJsonValue,
      },
    });
    if (input.severity === "HIGH" || input.severity === "CRITICAL") {
      logger.warn({ input }, `SECURITY EVENT [${input.severity}]: ${input.eventType}`);
    }
  } catch (err) {
    logger.error({ err, input }, "FAILED TO WRITE SECURITY EVENT");
  }
}
