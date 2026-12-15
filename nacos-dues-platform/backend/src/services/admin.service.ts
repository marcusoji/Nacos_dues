import { Prisma, SecuritySeverity } from "@prisma/client";
import { prisma } from "../config/prisma";
import { AppError } from "../utils/AppError";
import { ROLES, RoleName, PERMISSIONS } from "../constants/permissions";
import { hashPassword } from "../utils/password";
import { logAudit } from "./audit.service";
import { reconcileTransactionWithPaystackData } from "./payment.service";
import { pickBestMatchingDues } from "./dues.service";
import * as paystackService from "./paystack.service";
import { logger } from "../config/logger";
import { env } from "../config/env";
import {
  ActorScope,
  billableStudentScopeWhere,
  duesScopeWhere,
  studentScopeWhere,
  transactionScopeWhere,
} from "../utils/scope";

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
async function computeTotalExpectedKobo(sessionId: string, scope: ActorScope): Promise<bigint> {
  const [students, dues]: [
    { departmentId: string; facultyId: string; level: string }[],
    Prisma.DuesGetPayload<{ include: { assignments: true } }>[]
  ] = await Promise.all([
    prisma.student.findMany({
      where: billableStudentScopeWhere(scope, sessionId),
      select: { departmentId: true, facultyId: true, level: true },
    }),
    prisma.dues.findMany({
      where: { sessionId, isActive: true, deletedAt: null, ...duesScopeWhere(scope) },
      include: { assignments: true },
    }),
  ]);

  let total = 0n;
  for (const student of students) {
    const matched = pickBestMatchingDues(dues, student);
    if (matched) total += matched.amountKobo;
  }
  return total;
}

export async function getDashboardStats(scope: ActorScope, sessionId?: string) {
  const session = sessionId
    ? await prisma.academicSession.findUnique({ where: { id: sessionId } })
    : await prisma.academicSession.findFirst({ where: { isCurrent: true } });

  const [totalStudents, dues] = await Promise.all([
    session
      ? prisma.student.count({ where: billableStudentScopeWhere(scope, session.id) })
      : prisma.student.count({ where: { ...studentScopeWhere(scope), deletedAt: null, status: "ACTIVE" } }),
    session
      ? prisma.dues.findMany({ where: { sessionId: session.id, isActive: true, deletedAt: null, ...duesScopeWhere(scope) } })
      : Promise.resolve([]),
  ]);

  const duesIds = dues.map((d) => d.id);

  const [paidStudentRows, pendingCount, failedCount, successAgg] = await Promise.all([
    prisma.transaction.findMany({
      where: { duesId: { in: duesIds }, status: "SUCCESS", ...transactionScopeWhere(scope) },
      select: { studentId: true },
      distinct: ["studentId"],
    }),
    prisma.transaction.count({ where: { duesId: { in: duesIds }, status: { in: ["PENDING", "PROCESSING"] }, ...transactionScopeWhere(scope) } }),
    prisma.transaction.count({ where: { duesId: { in: duesIds }, status: { in: ["FAILED", "ABANDONED"] }, ...transactionScopeWhere(scope) } }),
    prisma.transaction.aggregate({ where: { duesId: { in: duesIds }, status: "SUCCESS", ...transactionScopeWhere(scope) }, _sum: { amountKobo: true } }),
  ]);

  const totalExpectedKobo = session ? await computeTotalExpectedKobo(session.id, scope) : 0n;
  const totalCollectedKobo = successAgg._sum.amountKobo ?? 0n;
  const paidStudents = paidStudentRows.length;

  return {
    session,
    scope: scope.scopeType,
    totalStudents,
    paidStudents,
    unpaidStudents: Math.max(totalStudents - paidStudents, 0),
    pendingPayments: pendingCount,
    failedPayments: failedCount,
    totalExpectedKobo: totalExpectedKobo.toString(),
    totalCollectedKobo: totalCollectedKobo.toString(),
    outstandingKobo: (totalExpectedKobo > totalCollectedKobo ? totalExpectedKobo - totalCollectedKobo : 0n).toString(),
    collectionPercentage: totalStudents > 0 ? Math.round((paidStudents / totalStudents) * 1000) / 10 : 0,
  };
}

export async function getPaymentsOverTime(scope: ActorScope, sessionId: string, days = 30) {
  const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
  const scopeClause =
    scope.scopeType === "DEPARTMENT" && scope.departmentId
      ? Prisma.sql`AND s.department_id = ${scope.departmentId}`
      : scope.scopeType === "FACULTY" && scope.facultyId
        ? Prisma.sql`AND s.faculty_id = ${scope.facultyId}`
        : Prisma.empty;

  const rows = await prisma.$queryRaw<{ day: Date; count: bigint; total: bigint }[]>`
    SELECT date_trunc('day', t."paid_at") as day, COUNT(*)::bigint as count, COALESCE(SUM(t."amount_kobo"), 0)::bigint as total
    FROM transactions t
    JOIN students s ON s.id = t."student_id"
    WHERE t."session_id" = ${sessionId} AND t.status = 'SUCCESS' AND t."paid_at" >= ${since} ${scopeClause}
    GROUP BY 1 ORDER BY 1 ASC
  `;
  return rows.map((r) => ({ date: r.day, count: Number(r.count), totalKobo: r.total.toString() }));
}

export async function getDepartmentBreakdown(scope: ActorScope, sessionId: string) {
  const departments = await prisma.department.findMany({
    where: {
      deletedAt: null,
      ...(scope.scopeType === "DEPARTMENT" && scope.departmentId ? { id: scope.departmentId } : {}),
      ...(scope.scopeType === "FACULTY" && scope.facultyId ? { facultyId: scope.facultyId } : {}),
    },
    include: { faculty: true },
  });
  const billableAll: ActorScope = { scopeType: "ALL" };
  const results = await Promise.all(
    departments.map(async (dept) => {
      const [studentCount, paidRows] = await Promise.all([
        prisma.student.count({
          where: { departmentId: dept.id, ...billableStudentScopeWhere(billableAll, sessionId) },
        }),
        prisma.transaction.findMany({
          where: { status: "SUCCESS", sessionId, student: { departmentId: dept.id } },
          select: { studentId: true },
          distinct: ["studentId"],
        }),
      ]);
      return { departmentId: dept.id, department: dept.name, faculty: dept.faculty.name, studentCount, paidCount: paidRows.length };
    })
  );
  return results.filter((r) => r.studentCount > 0);
}

export async function getChannelBreakdown(scope: ActorScope, sessionId: string) {
  const rows = await prisma.transaction.groupBy({
    by: ["channel"],
    where: { sessionId, status: "SUCCESS", ...transactionScopeWhere(scope) },
    _count: { _all: true },
    _sum: { amountKobo: true },
  });
  return rows.map((r) => ({ channel: r.channel ?? "UNKNOWN", count: r._count._all, totalKobo: (r._sum.amountKobo ?? 0n).toString() }));
}

/**
 * Per-body statement of account. Every payment settles into one Paystack
 * account, but this breaks the money down by the admin's scope so a
 * department/faculty executive can see exactly what their own body collected
 * (online and offline-cleared) against what it expected.
 */
export async function getStatementOfAccount(scope: ActorScope, sessionId: string) {
  const session = await prisma.academicSession.findUnique({ where: { id: sessionId } });
  if (!session) throw AppError.notFound("Academic session not found.");

  const [students, dues, transactions] = await Promise.all([
    prisma.student.findMany({
      where: billableStudentScopeWhere(scope, sessionId),
      select: {
        id: true,
        departmentId: true,
        facultyId: true,
        level: true,
        department: { select: { name: true } },
        faculty: { select: { name: true } },
      },
    }),
    prisma.dues.findMany({
      where: { sessionId, isActive: true, deletedAt: null, ...duesScopeWhere(scope) },
      include: { assignments: true },
    }),
    prisma.transaction.findMany({
      where: { sessionId, status: "SUCCESS", ...transactionScopeWhere(scope) },
      select: { studentId: true, amountKobo: true, provider: true },
    }),
  ]);

  const byDepartment = new Map<
    string,
    { departmentId: string; department: string; faculty: string; students: number; expectedKobo: bigint; collectedKobo: bigint }
  >();

  let totalExpectedKobo = 0n;
  for (const student of students) {
    const matched = pickBestMatchingDues(dues, student);
    const expected = matched?.amountKobo ?? 0n;
    totalExpectedKobo += expected;

    const entry = byDepartment.get(student.departmentId) ?? {
      departmentId: student.departmentId,
      department: student.department.name,
      faculty: student.faculty.name,
      students: 0,
      expectedKobo: 0n,
      collectedKobo: 0n,
    };
    entry.students += 1;
    entry.expectedKobo += expected;
    byDepartment.set(student.departmentId, entry);
  }

  const studentDept = new Map(students.map((s) => [s.id, s.departmentId]));
  let totalCollectedKobo = 0n;
  let onlineCollectedKobo = 0n;
  let offlineCollectedKobo = 0n;

  for (const txn of transactions) {
    totalCollectedKobo += txn.amountKobo;
    if (txn.provider === "OFFLINE") offlineCollectedKobo += txn.amountKobo;
    else onlineCollectedKobo += txn.amountKobo;

    const deptId = studentDept.get(txn.studentId);
    if (!deptId) continue;
    const entry = byDepartment.get(deptId);
    if (entry) entry.collectedKobo += txn.amountKobo;
  }

  return {
    session,
    scope: scope.scopeType,
    totalStudents: students.length,
    totalExpectedKobo: totalExpectedKobo.toString(),
    totalCollectedKobo: totalCollectedKobo.toString(),
    outstandingKobo: (totalExpectedKobo > totalCollectedKobo ? totalExpectedKobo - totalCollectedKobo : 0n).toString(),
    onlineCollectedKobo: onlineCollectedKobo.toString(),
    offlineCollectedKobo: offlineCollectedKobo.toString(),
    departments: Array.from(byDepartment.values()).map((d) => ({
      ...d,
      expectedKobo: d.expectedKobo.toString(),
      collectedKobo: d.collectedKobo.toString(),
      outstandingKobo: (d.expectedKobo > d.collectedKobo ? d.expectedKobo - d.collectedKobo : 0n).toString(),
    })),
  };
}

// ---------------------------------------------------------------------------
// Admin user management — SUPER_ADMIN only, step-up gated at the route layer.
// ---------------------------------------------------------------------------
export async function listAdmins() {
  const userRoles = await prisma.userRole.findMany({
    where: { role: { name: { in: [ROLES.ADMIN, ROLES.FINANCE_OFFICER, ROLES.SUPER_ADMIN] } } },
    include: {
      user: {
        select: {
          id: true,
          email: true,
          status: true,
          lastLoginAt: true,
          mfaEnabled: true,
          createdAt: true,
          adminScopeType: true,
          adminScopeFaculty: { select: { id: true, name: true } },
          adminScopeDepartment: { select: { id: true, name: true } },
          directPermissions: { include: { permission: { select: { code: true } } } },
        },
      },
      role: true,
    },
  });
  return userRoles.map((ur) => ({
    ...ur.user,
    role: ur.role.name,
    directPermissions: ur.user.directPermissions.map((p) => p.permission.code),
  }));
}

/** Only these can be granted directly to a named admin. Deliberately narrow:
 * a direct grant is an exception, not a second RBAC system. */
const DIRECT_GRANTABLE_PERMISSIONS = new Set<string>([PERMISSIONS.RECEIPTS_ISSUE]);

export async function createAdminUser(input: {
  email: string;
  temporaryPassword: string;
  role: Exclude<RoleName, "STUDENT">;
  scope?: { scopeType: "ALL" | "FACULTY" | "DEPARTMENT"; facultyId?: string; departmentId?: string };
  actorUserId: string;
  ctx: { ipAddress?: string; userAgent?: string };
}) {
  const existing = await prisma.user.findUnique({ where: { email: input.email } });
  if (existing) throw AppError.conflict("A user with this email already exists.", "EMAIL_TAKEN");

  const role = await prisma.role.findUnique({ where: { name: input.role } });
  if (!role) throw AppError.badRequest("Unknown role.", "INVALID_ROLE");

  if (input.scope?.scopeType === "FACULTY" && !input.scope.facultyId) {
    throw AppError.badRequest("A faculty must be selected for a faculty-scoped admin.", "INVALID_SCOPE");
  }
  if (input.scope?.scopeType === "DEPARTMENT" && !input.scope.departmentId) {
    throw AppError.badRequest("A department must be selected for a department-scoped admin.", "INVALID_SCOPE");
  }

  const passwordHash = await hashPassword(input.temporaryPassword);

  const user = await prisma.$transaction(async (tx) => {
    const created = await tx.user.create({
      data: {
        email: input.email,
        passwordHash,
        status: "ACTIVE",
        adminScopeType: input.scope?.scopeType ?? "ALL",
        adminScopeFacultyId: input.scope?.scopeType === "FACULTY" ? input.scope.facultyId : undefined,
        adminScopeDepartmentId: input.scope?.scopeType === "DEPARTMENT" ? input.scope.departmentId : undefined,
      },
    });
    await tx.userRole.create({ data: { userId: created.id, roleId: role.id, grantedBy: input.actorUserId } });
    await logAudit(
      {
        actorUserId: input.actorUserId,
        action: "ADMIN_CREATED",
        entityType: "User",
        entityId: created.id,
        newValue: { email: input.email, role: input.role, scope: input.scope ?? { scopeType: "ALL" } },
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

export async function updateAdminScope(input: {
  targetUserId: string;
  scopeType: "ALL" | "FACULTY" | "DEPARTMENT";
  facultyId?: string;
  departmentId?: string;
  actorUserId: string;
  ctx: { ipAddress?: string; userAgent?: string };
}) {
  if (input.scopeType === "FACULTY" && !input.facultyId) {
    throw AppError.badRequest("A faculty must be selected for a faculty-scoped admin.", "INVALID_SCOPE");
  }
  if (input.scopeType === "DEPARTMENT" && !input.departmentId) {
    throw AppError.badRequest("A department must be selected for a department-scoped admin.", "INVALID_SCOPE");
  }

  const existing = await prisma.user.findUnique({ where: { id: input.targetUserId } });
  if (!existing) throw AppError.notFound("Admin not found.");

  return prisma.$transaction(async (tx) => {
    const updated = await tx.user.update({
      where: { id: input.targetUserId },
      data: {
        adminScopeType: input.scopeType,
        adminScopeFacultyId: input.scopeType === "FACULTY" ? input.facultyId : null,
        adminScopeDepartmentId: input.scopeType === "DEPARTMENT" ? input.departmentId : null,
      },
    });
    await logAudit(
      {
        actorUserId: input.actorUserId,
        action: "ADMIN_SCOPE_CHANGED",
        entityType: "User",
        entityId: input.targetUserId,
        oldValue: {
          adminScopeType: existing.adminScopeType,
          adminScopeFacultyId: existing.adminScopeFacultyId,
          adminScopeDepartmentId: existing.adminScopeDepartmentId,
        },
        newValue: { adminScopeType: input.scopeType, facultyId: input.facultyId, departmentId: input.departmentId },
        ipAddress: input.ctx.ipAddress,
        userAgent: input.ctx.userAgent,
      },
      tx
    );
    return updated;
  });
}

export async function setAdminDirectPermissions(input: {
  targetUserId: string;
  permissionCodes: string[];
  actorUserId: string;
  ctx: { ipAddress?: string; userAgent?: string };
}) {
  const uniqueCodes = Array.from(new Set(input.permissionCodes));
  const notGrantable = uniqueCodes.filter((code) => !DIRECT_GRANTABLE_PERMISSIONS.has(code));
  if (notGrantable.length > 0) {
    throw AppError.badRequest(
      `These permissions cannot be granted directly: ${notGrantable.join(", ")}`,
      "PERMISSION_NOT_GRANTABLE"
    );
  }

  const target = await prisma.user.findUnique({ where: { id: input.targetUserId }, include: { directPermissions: true } });
  if (!target) throw AppError.notFound("Admin not found.");

  const permissions = await prisma.permission.findMany({ where: { code: { in: uniqueCodes } } });
  if (permissions.length !== uniqueCodes.length) {
    throw AppError.badRequest("One or more permission codes are unknown.", "UNKNOWN_PERMISSION");
  }

  return prisma.$transaction(async (tx) => {
    await tx.userPermission.deleteMany({ where: { userId: input.targetUserId } });
    for (const permission of permissions) {
      await tx.userPermission.create({
        data: { userId: input.targetUserId, permissionId: permission.id, grantedBy: input.actorUserId },
      });
    }
    await logAudit(
      {
        actorUserId: input.actorUserId,
        action: "ADMIN_PERMISSIONS_CHANGED",
        entityType: "User",
        entityId: input.targetUserId,
        oldValue: { permissionIds: target.directPermissions.map((p) => p.permissionId) },
        newValue: { permissions: uniqueCodes },
        ipAddress: input.ctx.ipAddress,
        userAgent: input.ctx.userAgent,
      },
      tx
    );
  });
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
