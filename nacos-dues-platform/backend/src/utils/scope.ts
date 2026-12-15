import type { Prisma } from "@prisma/client";

/**
 * An admin's data scope. This is what makes a department executive see only
 * their own department's students, transactions and dues while every payment
 * still settles into the same Paystack account.
 */
export type ScopeType = "ALL" | "FACULTY" | "DEPARTMENT";

export interface ActorScope {
  scopeType: ScopeType;
  facultyId?: string | null;
  departmentId?: string | null;
}

export interface ScopeSource {
  adminScopeType?: string | null;
  adminScopeFacultyId?: string | null;
  adminScopeDepartmentId?: string | null;
  /** Derived from the department when the scope is DEPARTMENT. */
  adminScopeDepartmentFacultyId?: string | null;
}

/**
 * Collapses a user's raw scope columns into a usable scope. A DEPARTMENT or
 * FACULTY scope with a missing target id is treated as ALL rather than
 * accidentally returning an empty/unfiltered result — the caller's permission
 * checks are still the primary gate, this only narrows data.
 */
export function normalizeScope(source: ScopeSource): ActorScope {
  if (source.adminScopeType === "DEPARTMENT" && source.adminScopeDepartmentId) {
    return {
      scopeType: "DEPARTMENT",
      departmentId: source.adminScopeDepartmentId,
      facultyId: source.adminScopeDepartmentFacultyId ?? source.adminScopeFacultyId ?? null,
    };
  }
  if (source.adminScopeType === "FACULTY" && source.adminScopeFacultyId) {
    return { scopeType: "FACULTY", facultyId: source.adminScopeFacultyId };
  }
  return { scopeType: "ALL" };
}

export function studentScopeWhere(scope: ActorScope): Prisma.StudentWhereInput {
  if (scope.scopeType === "DEPARTMENT" && scope.departmentId) return { departmentId: scope.departmentId };
  if (scope.scopeType === "FACULTY" && scope.facultyId) return { facultyId: scope.facultyId };
  return {};
}

export function transactionScopeWhere(scope: ActorScope): Prisma.TransactionWhereInput {
  if (scope.scopeType === "DEPARTMENT" && scope.departmentId) return { student: { departmentId: scope.departmentId } };
  if (scope.scopeType === "FACULTY" && scope.facultyId) return { student: { facultyId: scope.facultyId } };
  return {};
}

/**
 * Students who count toward a given session's expected collection. A
 * 400-level student becomes GRADUATED as soon as they pay, so "ACTIVE only"
 * would make the expected/collected figures shrink after payment. Graduates
 * belong to the session they graduated in, and an extension keeps them
 * billable in the extension session.
 */
export function billableStudentScopeWhere(scope: ActorScope, sessionId: string): Prisma.StudentWhereInput {
  return {
    deletedAt: null,
    AND: [
      studentScopeWhere(scope),
      {
        OR: [
          { status: "ACTIVE" },
          { status: "GRADUATED", graduationSessionId: sessionId },
          { status: "GRADUATED", hasExtension: true, extensionSessionId: sessionId },
        ],
      },
    ],
  };
}

export function offlineClaimScopeWhere(scope: ActorScope): Prisma.OfflinePaymentClaimWhereInput {
  if (scope.scopeType === "DEPARTMENT" && scope.departmentId) return { student: { departmentId: scope.departmentId } };
  if (scope.scopeType === "FACULTY" && scope.facultyId) return { student: { facultyId: scope.facultyId } };
  return {};
}

/**
 * Which Dues records a scoped admin may see. Global dues (no assignment rows)
 * and level-scoped dues apply to everyone, so they stay visible. Department
 * and faculty dues only stay visible to the matching body — this is the
 * "each department pays only their own dues" rule at the read layer; the
 * payment layer enforces it separately via pickBestMatchingDues.
 */
export function duesScopeWhere(scope: ActorScope): Prisma.DuesWhereInput {
  if (scope.scopeType === "ALL") return {};

  const applicable: Prisma.DuesAssignmentWhereInput[] = [{ scopeType: "LEVEL" }, { scopeType: "ALL" }];

  if (scope.scopeType === "DEPARTMENT") {
    if (scope.departmentId) applicable.push({ scopeType: "DEPARTMENT", departmentId: scope.departmentId });
    if (scope.facultyId) applicable.push({ scopeType: "FACULTY", facultyId: scope.facultyId });
  } else if (scope.facultyId) {
    applicable.push({ scopeType: "FACULTY", facultyId: scope.facultyId });
    applicable.push({ scopeType: "DEPARTMENT", department: { facultyId: scope.facultyId } });
  }

  return {
    OR: [{ assignments: { none: {} } }, { assignments: { some: { OR: applicable } } }],
  };
}

export function actorScopeFromUser(user?: {
  scopeType?: string | null;
  scopeFacultyId?: string | null;
  scopeDepartmentId?: string | null;
}): ActorScope {
  if (user?.scopeType === "DEPARTMENT" && user.scopeDepartmentId) {
    return { scopeType: "DEPARTMENT", departmentId: user.scopeDepartmentId, facultyId: user.scopeFacultyId ?? null };
  }
  if (user?.scopeType === "FACULTY" && user.scopeFacultyId) {
    return { scopeType: "FACULTY", facultyId: user.scopeFacultyId };
  }
  return { scopeType: "ALL" };
}

export function isWithinScope(scope: ActorScope, target: { departmentId?: string | null; facultyId?: string | null }): boolean {
  if (scope.scopeType === "DEPARTMENT") return Boolean(scope.departmentId) && target.departmentId === scope.departmentId;
  if (scope.scopeType === "FACULTY") return Boolean(scope.facultyId) && target.facultyId === scope.facultyId;
  return true;
}

/**
 * Derives the calendar year a receipt should carry from a session name like
 * "2024/2025" → 2024. Used for deliberate backdating when issuing a receipt
 * for an earlier session; falls back to the current year if the name does not
 * follow the standard pattern.
 */
export function receiptYearFromSessionName(sessionName: string | null | undefined, fallbackYear = new Date().getFullYear()): number {
  const match = /^(\d{4})\s*\/\s*(\d{4})$/.exec(sessionName?.trim() ?? "");
  if (!match) return fallbackYear;
  const startYear = Number(match[1]);
  return Number.isFinite(startYear) ? startYear : fallbackYear;
}

export function isBackdatedReceiptYear(receiptYear: number, now = new Date()): boolean {
  return receiptYear < now.getFullYear();
}

/** Human label used in UI copy and audit trails. */
export function describeScope(scope: ActorScope, names?: { facultyName?: string | null; departmentName?: string | null }): string {
  if (scope.scopeType === "DEPARTMENT") return names?.departmentName ?? "Department";
  if (scope.scopeType === "FACULTY") return names?.facultyName ?? "Faculty";
  return "All departments";
}
