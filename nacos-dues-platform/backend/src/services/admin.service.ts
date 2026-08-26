import { Prisma, SecuritySeverity } from "@prisma/client";
import { prisma } from "../config/prisma";
import { AppError } from "../utils/AppError";
import { ROLES, RoleName } from "../constants/permissions";
import { hashPassword } from "../utils/password";
import { logAudit } from "./audit.service";
import { reconcileTransactionWithPaystackData } from "./payment.service";
import { pickBestMatchingDues } from "./dues.service";
import * as paystackService from "./paystack.service";
import { logger } from "../config/logger";
import { env } from "../config/env";

// ---------------------------------------------------------------------------
// Dashboard statistics (Section 24)
// ---------------------------------------------------------------------------

/**
 * Expected collection for a session is NOT amount * totalStudents, and
 * NOT even a per-due student count summed across dues records (that
 * double-counts any student who falls under two overlapping-scope Dues
 * records, since a student only ever actually owes ONE of them). This
 * sums, over every active student, whichever single Dues record
 * pickBestMatchingDues resolves for them — the exact same resolution the
 * payment flow itself uses — so this figure can never disagree with what
 * students are actually charged.
 */
async function computeTotalExpectedKobo(sessionId: string): Promise<bigint> {
  const [students, dues]: [
    { departmentId: string; facultyId: string }[],
    Prisma.DuesGetPayload<{ include: { assignments: true } }>[]
  ] = await Promise.all([
    prisma.student.findMany({
      where: { status: "ACTIVE", deletedAt: null },
      select: { departmentId: true, facultyId: true },
    }),
    prisma.dues.findMany({ where: { sessionId, isActive: true }, include: { assignments: true } }),
  ]);

  let total = 0n;
  for (const student of students) {
    const matched = pickBestMatchingDues(dues, student);
    if (matched) total += matched.amountKobo;
  }
  return total;
}

export async function getDashboardStats(sessionId?: string) {
  const session = sessionId
    ? await prisma.academicSession.findUnique({ where: { id: sessionId } })
    : await prisma.academicSession.findFirst({ where: { isCurrent: true } });

  const [totalStudents, dues] = await Promise.all([
    prisma.student.count({ where: { deletedAt: null, status: "ACTIVE" } }),
    session ? prisma.dues.findMany({ where: { sessionId: session.id, isActive: true } }) : Promise.resolve([]),
  ]);

  const duesIds = dues.map((d) => d.id);

  const [successCount, pendingCount, failedCount, successAgg] = await Promise.all([
    prisma.transaction.count({ where: { duesId: { in: duesIds }, status: "SUCCESS" } }),
    prisma.transaction.count({ where: { duesId: { in: duesIds }, status: { in: ["PENDING", "PROCESSING"] } } }),
    prisma.transaction.count({ where: { duesId: { in: duesIds }, status: { in: ["FAILED", "ABANDONED"] } } }),
    prisma.transaction.aggregate({ where: { duesId: { in: duesIds }, status: "SUCCESS" }, _sum: { amountKobo: true } }),
  ]);

  const totalExpectedKobo = session ? await computeTotalExpectedKobo(session.id) : 0n;
  const totalCollectedKobo = successAgg._sum.amountKobo ?? 0n;

  return {
    session,
    totalStudents,
    paidStudents: successCount,
    unpaidStudents: Math.max(totalStudents - successCount, 0),
    pendingPayments: pendingCount,
    failedPayments: failedCount,
    totalExpectedKobo: totalExpectedKobo.toString(),
    totalCollectedKobo: totalCollectedKobo.toString(),
    collectionPercentage: totalStudents > 0 ? Math.round((successCount / totalStudents) * 1000) / 10 : 0,
  };
}

export async function getPaymentsOverTime(sessionId: string, days = 30) {
  const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
  const rows = await prisma.$queryRaw<{ day: Date; count: bigint; total: bigint }[]>`
    SELECT date_trunc('day', "paid_at") as day, COUNT(*)::bigint as count, COALESCE(SUM("amount_kobo"), 0)::bigint as total
    FROM transactions
    WHERE "session_id" = ${sessionId} AND status = 'SUCCESS' AND "paid_at" >= ${since}
    GROUP BY 1 ORDER BY 1 ASC
  `;
  return rows.map((r) => ({ date: r.day, count: Number(r.count), totalKobo: r.total.toString() }));
}

export async function getDepartmentBreakdown(sessionId: string) {
  const departments = await prisma.department.findMany({ where: { deletedAt: null }, include: { faculty: true } });
  const results = await Promise.all(
    departments.map(async (dept) => {
      const [studentCount, paidCount] = await Promise.all([
        prisma.student.count({ where: { departmentId: dept.id, deletedAt: null, status: "ACTIVE" } }),
        prisma.transaction.count({
          where: { status: "SUCCESS", sessionId, student: { departmentId: dept.id } },
        }),
      ]);
      return { department: dept.name, faculty: dept.faculty.name, studentCount, paidCount };
    })
  );
  return results.filter((r) => r.studentCount > 0);
}

export async function getChannelBreakdown(sessionId: string) {
  const rows = await prisma.transaction.groupBy({
    by: ["channel"],
    where: { sessionId, status: "SUCCESS" },
    _count: { _all: true },
    _sum: { amountKobo: true },
  });
  return rows.map((r) => ({ channel: r.channel ?? "UNKNOWN", count: r._count._all, totalKobo: (r._sum.amountKobo ?? 0n).toString() }));
}

// ---------------------------------------------------------------------------
// Admin user management — SUPER_ADMIN only, step-up gated at the route layer.
// ---------------------------------------------------------------------------
export async function listAdmins() {
  const userRoles = await prisma.userRole.findMany({
    where: { role: { name: { in: [ROLES.ADMIN, ROLES.FINANCE_OFFICER, ROLES.SUPER_ADMIN] } } },
    include: { user: { select: { id: true, email: true, status: true, lastLoginAt: true, mfaEnabled: true, createdAt: true } }, role: true },
  });
  return userRoles.map((ur) => ({ ...ur.user, role: ur.role.name }));
}

export async function createAdminUser(input: {
  email: string;
  temporaryPassword: string;
  role: Exclude<RoleName, "STUDENT">;
  actorUserId: string;
  ctx: { ipAddress?: string; userAgent?: string };
}) {
  const existing = await prisma.user.findUnique({ where: { email: input.email } });
  if (existing) throw AppError.conflict("A user with this email already exists.", "EMAIL_TAKEN");

  const role = await prisma.role.findUnique({ where: { name: input.role } });
  if (!role) throw AppError.badRequest("Unknown role.", "INVALID_ROLE");

  const passwordHash = await hashPassword(input.temporaryPassword);

  const user = await prisma.$transaction(async (tx) => {
    const created = await tx.user.create({ data: { email: input.email, passwordHash, status: "ACTIVE" } });
    await tx.userRole.create({ data: { userId: created.id, roleId: role.id, grantedBy: input.actorUserId } });
    await logAudit(
      {
        actorUserId: input.actorUserId,
        action: "ADMIN_CREATED",
        entityType: "User",
        entityId: created.id,
        newValue: { email: input.email, role: input.role },
        ipAddress: input.ctx.ipAddress,
        userAgent: input.ctx.userAgent,
      },
      tx
    );
    return created;
  });

  if (input.role === ROLES.SUPER_ADMIN) {
    logger.warn({ userId: user.id }, "New SUPER_ADMIN created — MFA enrollment is required before first sensitive action.");
  }

  return user;
}

export async function changeAdminRole(input: {
  targetUserId: string;
  newRole: Exclude<RoleName, "STUDENT">;
  actorUserId: string;
  ctx: { ipAddress?: string; userAgent?: string };
}) {
  const role = await prisma.role.findUnique({ where: { name: input.newRole } });
  if (!role) throw AppError.badRequest("Unknown role.", "INVALID_ROLE");

  const currentRoles = await prisma.userRole.findMany({ where: { userId: input.targetUserId }, include: { role: true } });

  await prisma.$transaction(async (tx) => {
    await tx.userRole.deleteMany({ where: { userId: input.targetUserId } });
    await tx.userRole.create({ data: { userId: input.targetUserId, roleId: role.id, grantedBy: input.actorUserId } });
    await logAudit(
      {
        actorUserId: input.actorUserId,
        action: "ADMIN_ROLE_CHANGED",
        entityType: "User",
        entityId: input.targetUserId,
        oldValue: { roles: currentRoles.map((r) => r.role.name) },
        newValue: { roles: [input.newRole] },
        ipAddress: input.ctx.ipAddress,
        userAgent: input.ctx.userAgent,
      },
      tx
    );
  });
}

export async function suspendAdmin(targetUserId: string, actorUserId: string): Promise<void> {
  await prisma.user.update({ where: { id: targetUserId }, data: { status: "SUSPENDED" } });
  await prisma.refreshToken.updateMany({ where: { userId: targetUserId, revokedAt: null }, data: { revokedAt: new Date() } });
  await logAudit({ actorUserId, action: "ADMIN_SUSPENDED", entityType: "User", entityId: targetUserId });
}

// ---------------------------------------------------------------------------
// Reconciliation (Section 25) — compares local records against Paystack's
// own transaction list for a period and classifies every discrepancy.
// Paystack's `GET /transaction` endpoint supports `from`/`to`/`status`
// filters and pagination via `page`/`perPage`.
// ---------------------------------------------------------------------------
interface ReconciliationMismatch {
  type: "MISSING_LOCALLY" | "STATUS_MISMATCH" | "AMOUNT_MISMATCH" | "UNKNOWN_LOCAL_PENDING";
  reference: string;
  details: Record<string, unknown>;
}

export async function runReconciliation(input: { from: Date; to: Date; initiatedById: string }) {
  const run = await prisma.reconciliationRun.create({
    data: { initiatedById: input.initiatedById, periodStart: input.from, periodEnd: input.to, status: "RUNNING" },
  });

  const mismatches: ReconciliationMismatch[] = [];

  try {
    // 1. Pull every successful Paystack transaction in the window.
    const paystackTransactions = await fetchAllPaystackTransactions(input.from, input.to);

    for (const pTxn of paystackTransactions) {
      const local = await prisma.transaction.findFirst({
        where: { OR: [{ reference: pTxn.reference }, { paystackReference: pTxn.reference }] },
      });

      if (!local) {
        mismatches.push({ type: "MISSING_LOCALLY", reference: pTxn.reference, details: { paystackStatus: pTxn.status, amount: pTxn.amount } });
        continue;
      }

      if (local.status !== "SUCCESS" && pTxn.status === "success") {
        // Local record hasn't caught up. Re-verify through the full verify
        // endpoint (not the partial list-endpoint row) before reconciling —
        // same "never trust a partial payload" rule used everywhere else.
        const fullData = await paystackService.verifyTransaction(local.reference);
        await reconcileTransactionWithPaystackData(local.id, fullData, "POLL");
        mismatches.push({
          type: "STATUS_MISMATCH",
          reference: pTxn.reference,
          details: { localStatus: local.status, paystackStatus: pTxn.status, autoFixed: true },
        });
      } else if (local.status === "SUCCESS" && BigInt(Math.round(pTxn.amount)) !== local.amountKobo) {
        mismatches.push({
          type: "AMOUNT_MISMATCH",
          reference: pTxn.reference,
          details: { localAmountKobo: local.amountKobo.toString(), paystackAmountKobo: pTxn.amount },
        });
      }
    }

    // 2. Flag anything local that's still PENDING/PROCESSING well past its
    // expiry — Paystack has no record moving forward, so it's genuinely stuck.
    const stalePending = await prisma.transaction.findMany({
      where: { status: { in: ["PENDING", "PROCESSING"] }, createdAt: { lt: input.from } },
    });
    for (const t of stalePending) {
      mismatches.push({ type: "UNKNOWN_LOCAL_PENDING", reference: t.reference, details: { createdAt: t.createdAt } });
    }

    const completed = await prisma.reconciliationRun.update({
      where: { id: run.id },
      data: {
        status: "COMPLETED",
        localCount: await prisma.transaction.count({ where: { status: "SUCCESS", paidAt: { gte: input.from, lte: input.to } } }),
        paystackCount: paystackTransactions.length,
        mismatchCount: mismatches.length,
        mismatches: mismatches as unknown as Prisma.InputJsonValue,
        completedAt: new Date(),
      },
    });

    await logAudit({ actorUserId: input.initiatedById, action: "RECONCILIATION_RUN", entityType: "ReconciliationRun", entityId: run.id, newValue: { mismatchCount: mismatches.length } });

    return completed;
  } catch (err) {
    await prisma.reconciliationRun.update({ where: { id: run.id }, data: { status: "FAILED", completedAt: new Date() } });
    throw err;
  }
}

// ---------------------------------------------------------------------------
// Audit / security event viewing (Section 24 — "Tables: ... Audit events")
// ---------------------------------------------------------------------------
export async function listAuditLogs(params: { action?: string; entityType?: string; actorUserId?: string; page: number; pageSize: number }) {
  const where = {
    ...(params.action ? { action: params.action } : {}),
    ...(params.entityType ? { entityType: params.entityType } : {}),
    ...(params.actorUserId ? { actorUserId: params.actorUserId } : {}),
  };
  const [items, total] = await Promise.all([
    prisma.auditLog.findMany({
      where,
      include: { actor: { select: { email: true } } },
      orderBy: { createdAt: "desc" },
      skip: (params.page - 1) * params.pageSize,
      take: params.pageSize,
    }),
    prisma.auditLog.count({ where }),
  ]);
  return { items, total, page: params.page, pageSize: params.pageSize, totalPages: Math.ceil(total / params.pageSize) };
}

export async function listSecurityEvents(params: { severity?: SecuritySeverity; resolved?: boolean; page: number; pageSize: number }) {
  const where = {
    ...(params.severity ? { severity: params.severity } : {}),
    ...(params.resolved !== undefined ? { resolved: params.resolved } : {}),
  };
  const [items, total] = await Promise.all([
    prisma.securityEvent.findMany({ where, orderBy: { createdAt: "desc" }, skip: (params.page - 1) * params.pageSize, take: params.pageSize }),
    prisma.securityEvent.count({ where }),
  ]);
  return { items, total, page: params.page, pageSize: params.pageSize, totalPages: Math.ceil(total / params.pageSize) };
}

export async function resolveSecurityEvent(id: string, resolvedBy: string): Promise<void> {
  await prisma.securityEvent.update({ where: { id }, data: { resolved: true, resolvedAt: new Date(), resolvedBy } });
  await logAudit({ actorUserId: resolvedBy, action: "SECURITY_EVENT_RESOLVED", entityType: "SecurityEvent", entityId: id });
}

async function fetchAllPaystackTransactions(from: Date, to: Date) {
  // Thin, local extension for Paystack's transaction LIST endpoint — kept
  // here rather than in paystack.service.ts since it's only used by
  // reconciliation, and to keep that file's surface minimal and auditable.
  const results: Array<{ reference: string; status: string; amount: number; id: number }> = [];
  let page = 1;
  const perPage = 100;

  // Safety cap: a departmental NACOS chapter will not have 50,000
  // transactions in one reconciliation window. This bounds worst-case
  // runtime if a date range is fat-fingered to "the last 10 years".
  const MAX_PAGES = 500;

  while (page <= MAX_PAGES) {
    const url = `${env.PAYSTACK_BASE_URL}/transaction?perPage=${perPage}&page=${page}&from=${from.toISOString()}&to=${to.toISOString()}&status=success`;
    const res = await fetch(url, { headers: { Authorization: `Bearer ${env.PAYSTACK_SECRET_KEY}` } });
    const json = (await res.json()) as { status: boolean; data: Array<{ reference: string; status: string; amount: number; id: number }>; meta?: { next?: number } };
    if (!json.status) break;
    results.push(...json.data);
    if (!json.data.length || json.data.length < perPage) break;
    page += 1;
  }

  return results;
}
