import { Prisma, Student } from "@prisma/client";
import { prisma } from "../config/prisma";
import { AppError } from "../utils/AppError";
import { logAudit } from "./audit.service";
import { normalizeLevel } from "../utils/graduation";
import { ActorScope, duesScopeWhere } from "../utils/scope";

export interface DuesLike {
  assignments: {
    scopeType: "ALL" | "FACULTY" | "DEPARTMENT" | "LEVEL";
    facultyId: string | null;
    departmentId: string | null;
    level?: string | null;
  }[];
}
export interface StudentScopeFields {
  departmentId: string;
  facultyId: string;
  level?: string;
}

/**
 * Pure matching rule, shared by resolveApplicableDues (single student,
 * queries the DB) and admin.service.ts's expected-collection calculation
 * (all students at once, in memory) — extracted specifically so those two
 * call sites can never disagree with each other about which due a given
 * student owes. A student is only ever resolved to picks exactly one Dues
 * record here; do not call this per-due expecting to sum independently
 * across records without also deduplicating by student, or a student
 * matched by two overlapping-scope Dues records in the same session will
 * be double-counted.
 *
 * Specificity order: DEPARTMENT > LEVEL > FACULTY > ALL.
 */
export function pickBestMatchingDues<T extends DuesLike>(duesForSession: T[], student: StudentScopeFields): T | null {
  const studentLevel = normalizeLevel(student.level);
  const scored = duesForSession
    .map((dues) => {
      if (dues.assignments.length === 0) return { dues, score: 0 }; // ALL, implicit
      const deptMatch = dues.assignments.find((a) => a.scopeType === "DEPARTMENT" && a.departmentId === student.departmentId);
      if (deptMatch) return { dues, score: 3 };
      const levelMatch = studentLevel
        ? dues.assignments.find((a) => a.scopeType === "LEVEL" && a.level && normalizeLevel(a.level) === studentLevel)
        : undefined;
      if (levelMatch) return { dues, score: 2 };
      const facultyMatch = dues.assignments.find((a) => a.scopeType === "FACULTY" && a.facultyId === student.facultyId);
      if (facultyMatch) return { dues, score: 1 };
      const allMatch = dues.assignments.find((a) => a.scopeType === "ALL");
      if (allMatch) return { dues, score: 0 };
      return null; // has assignments, but none matches this student — not applicable
    })
    .filter((x): x is { dues: T; score: number } => x !== null)
    .sort((a, b) => b.score - a.score);

  return scored[0]?.dues ?? null;
}

/**
 * Resolves the single Dues record that applies to a given student for a
 * given session, respecting DuesAssignment scoping (Section 11/18). Priority:
 * a DEPARTMENT-scoped assignment beats a LEVEL-scoped one, which beats a
 * FACULTY-scoped one, which beats ALL. If a Dues record has zero assignment
 * rows, it is treated as ALL —
 * this keeps the common case (one flat fee for everyone) free of setup.
 *
 * Returns null if no active dues exist for the session (nothing to pay).
 *
 * The explicit return type here (rather than leaning on inference through
 * pickBestMatchingDues's generic) is deliberate: this return value flows
 * straight into payment.service.ts's amount-resolution for a real charge,
 * so the exact shape callers can rely on is spelled out rather than left
 * to whatever the generic happens to infer.
 */
export async function resolveApplicableDues(
  student: Student,
  sessionId: string
): Promise<Prisma.DuesGetPayload<{ include: { assignments: true; session: true } }> | null> {
  const duesForSession = await prisma.dues.findMany({
    where: { sessionId, isActive: true, deletedAt: null },
    include: { assignments: true, session: true },
  });

  if (duesForSession.length === 0) return null;

  return pickBestMatchingDues(duesForSession, student);
}

/**
 * Visibility and write authority are not the same thing. A faculty admin can
 * SEE a global/level dues because their students may be charged it, but they
 * must not be able to change its amount for every other body.
 */
function isDuesWritableByScope(
  dues: {
    assignments: {
      scopeType: "ALL" | "FACULTY" | "DEPARTMENT" | "LEVEL";
      facultyId: string | null;
      departmentId: string | null;
      department?: { facultyId: string } | null;
    }[];
  },
  scope: ActorScope
): boolean {
  if (scope.scopeType === "ALL") return true;
  if (dues.assignments.length === 0) return false;

  if (scope.scopeType === "DEPARTMENT") {
    return dues.assignments.every(
      (assignment) => assignment.scopeType === "DEPARTMENT" && assignment.departmentId === scope.departmentId
    );
  }

  return dues.assignments.every(
    (assignment) =>
      (assignment.scopeType === "FACULTY" && assignment.facultyId === scope.facultyId) ||
      (assignment.scopeType === "DEPARTMENT" && assignment.department?.facultyId === scope.facultyId)
  );
}

// ---------------------------------------------------------------------------
// Admin CRUD
// ---------------------------------------------------------------------------
function cleanContact(value: string | null | undefined): string | null {
  return value?.trim() || null;
}

export async function createDues(input: {
  sessionId: string;
  title: string;
  description?: string;
  amountKobo: bigint;
  contactRole?: string;
  contactName?: string;
  contactWhatsapp?: string;
  createdByUserId: string;
  actorScope: ActorScope;
  scope?:
    | { type: "ALL" }
    | { type: "FACULTY"; facultyId: string }
    | { type: "DEPARTMENT"; departmentId: string }
    | { type: "LEVEL"; level: string };
  ctx: { ipAddress?: string; userAgent?: string };
}) {
  if (input.amountKobo <= 0n) throw AppError.badRequest("Dues amount must be greater than zero.", "INVALID_AMOUNT");

  if (input.actorScope.scopeType !== "ALL") {
    if (!input.scope || input.scope.type === "ALL" || input.scope.type === "LEVEL") {
      throw AppError.forbidden("Scoped administrators can only create dues for their own department or faculty.", "DUES_SCOPE_FORBIDDEN");
    }
    if (
      input.scope.type === "DEPARTMENT" &&
      input.actorScope.scopeType === "DEPARTMENT" &&
      input.actorScope.departmentId !== input.scope.departmentId
    ) {
      throw AppError.forbidden("You can only create dues for your own department.", "DUES_SCOPE_FORBIDDEN");
    }
    if (input.scope.type === "FACULTY" && input.actorScope.scopeType !== "FACULTY") {
      throw AppError.forbidden("You can only create dues for your own faculty.", "DUES_SCOPE_FORBIDDEN");
    }
    if (input.scope.type === "FACULTY" && input.actorScope.facultyId !== input.scope.facultyId) {
      throw AppError.forbidden("You can only create dues for your own faculty.", "DUES_SCOPE_FORBIDDEN");
    }
    if (input.scope.type === "DEPARTMENT" && input.actorScope.scopeType === "FACULTY") {
      const department = await prisma.department.findUnique({ where: { id: input.scope.departmentId }, select: { facultyId: true } });
      if (!department || department.facultyId !== input.actorScope.facultyId) {
        throw AppError.forbidden("That department is outside your faculty.", "DUES_SCOPE_FORBIDDEN");
      }
    }
  }

  const dues = await prisma.$transaction(async (tx) => {
    const created = await tx.dues.create({
      data: {
        sessionId: input.sessionId,
        title: input.title,
        description: input.description,
        amountKobo: input.amountKobo,
        contactRole: cleanContact(input.contactRole),
        contactName: cleanContact(input.contactName),
        contactWhatsapp: cleanContact(input.contactWhatsapp),
        createdBy: input.createdByUserId,
      },
    });

    if (input.scope && input.scope.type !== "ALL") {
      await tx.duesAssignment.create({
        data: {
          duesId: created.id,
          scopeType: input.scope.type,
          facultyId: input.scope.type === "FACULTY" ? input.scope.facultyId : undefined,
          departmentId: input.scope.type === "DEPARTMENT" ? input.scope.departmentId : undefined,
          level: input.scope.type === "LEVEL" ? normalizeLevel(input.scope.level) : undefined,
        },
      });
    }

    await logAudit(
      {
        actorUserId: input.createdByUserId,
        action: "DUES_CREATED",
        entityType: "Dues",
        entityId: created.id,
        newValue: { title: created.title, amountKobo: created.amountKobo.toString() },
        ipAddress: input.ctx.ipAddress,
        userAgent: input.ctx.userAgent,
      },
      tx
    );

    return created;
  });

  return dues;
}

/** Changing a dues amount is a step-up-gated action (Section 27) — the
 * permission + step-up check happens in the controller/middleware layer;
 * this function focuses on doing the update safely and audibly. */
export async function updateDuesAmount(input: {
  duesId: string;
  newAmountKobo: bigint;
  actorUserId: string;
  actorScope: ActorScope;
  reason: string;
  ctx: { ipAddress?: string; userAgent?: string };
}) {
  if (input.newAmountKobo <= 0n) throw AppError.badRequest("Dues amount must be greater than zero.", "INVALID_AMOUNT");
  if (!input.reason?.trim()) throw AppError.badRequest("A reason is required to change a dues amount.", "REASON_REQUIRED");

  const existing = await prisma.dues.findFirst({
    where: { id: input.duesId, deletedAt: null, ...duesScopeWhere(input.actorScope) },
    include: { assignments: { include: { department: { select: { facultyId: true } } } } },
  });
  if (!existing) throw AppError.notFound("Dues record not found.");
  if (!isDuesWritableByScope(existing, input.actorScope)) {
    throw AppError.forbidden("This dues belongs to another body and cannot be changed by your scope.", "DUES_SCOPE_FORBIDDEN");
  }

  const updated = await prisma.$transaction(async (tx) => {
    const result = await tx.dues.update({
      where: { id: input.duesId },
      data: { amountKobo: input.newAmountKobo },
    });

    await logAudit(
      {
        actorUserId: input.actorUserId,
        action: "DUES_AMOUNT_CHANGED",
        entityType: "Dues",
        entityId: input.duesId,
        oldValue: { amountKobo: existing.amountKobo.toString() },
        newValue: { amountKobo: input.newAmountKobo.toString() },
        reason: input.reason,
        ipAddress: input.ctx.ipAddress,
        userAgent: input.ctx.userAgent,
      },
      tx
    );

    return result;
  });

  return updated;
}

export async function updateDuesContact(input: {
  duesId: string;
  contactRole?: string | null;
  contactName?: string | null;
  contactWhatsapp?: string | null;
  actorUserId: string;
  actorScope: ActorScope;
  ctx: { ipAddress?: string; userAgent?: string };
}) {
  const existing = await prisma.dues.findFirst({
    where: { id: input.duesId, deletedAt: null, ...duesScopeWhere(input.actorScope) },
    include: { assignments: { include: { department: { select: { facultyId: true } } } } },
  });
  if (!existing) throw AppError.notFound("Dues record not found.");
  if (!isDuesWritableByScope(existing, input.actorScope)) {
    throw AppError.forbidden("This dues belongs to another body and cannot be changed by your scope.", "DUES_SCOPE_FORBIDDEN");
  }

  return prisma.$transaction(async (tx) => {
    const updated = await tx.dues.update({
      where: { id: input.duesId },
      data: {
        contactRole: cleanContact(input.contactRole),
        contactName: cleanContact(input.contactName),
        contactWhatsapp: cleanContact(input.contactWhatsapp),
      },
    });
    await logAudit(
      {
        actorUserId: input.actorUserId,
        action: "DUES_CONTACT_CHANGED",
        entityType: "Dues",
        entityId: input.duesId,
        oldValue: {
          contactRole: existing.contactRole,
          contactName: existing.contactName,
          contactWhatsapp: existing.contactWhatsapp,
        },
        newValue: {
          contactRole: updated.contactRole,
          contactName: updated.contactName,
          contactWhatsapp: updated.contactWhatsapp,
        },
        ipAddress: input.ctx.ipAddress,
        userAgent: input.ctx.userAgent,
      },
      tx
    );
    return updated;
  });
}

export async function listDues(sessionId?: string, scope?: ActorScope) {
  return prisma.dues.findMany({
    where: {
      deletedAt: null,
      ...(sessionId ? { sessionId } : {}),
      ...(scope ? duesScopeWhere(scope) : {}),
    },
    include: { session: true, assignments: { include: { faculty: true, department: true } } },
    orderBy: { createdAt: "desc" },
  });
}

export async function listSessions() {
  return prisma.academicSession.findMany({ orderBy: { startDate: "desc" } });
}

export async function createSession(input: {
  name: string;
  startDate: Date;
  endDate: Date;
  makeCurrent?: boolean;
  actorUserId: string;
}) {
  return prisma.$transaction(async (tx) => {
    if (input.makeCurrent) {
      await tx.academicSession.updateMany({ where: { isCurrent: true }, data: { isCurrent: false } });
    }
    const session = await tx.academicSession.create({
      data: {
        name: input.name,
        startDate: input.startDate,
        endDate: input.endDate,
        isCurrent: Boolean(input.makeCurrent),
      },
    });
    await logAudit(
      { actorUserId: input.actorUserId, action: "SESSION_CREATED", entityType: "AcademicSession", entityId: session.id, newValue: { name: session.name } },
      tx
    );
    return session;
  });
}

export async function setCurrentSession(sessionId: string, actorUserId: string) {
  return prisma.$transaction(async (tx: Prisma.TransactionClient) => {
    await tx.academicSession.updateMany({ where: { isCurrent: true }, data: { isCurrent: false } });
    const session = await tx.academicSession.update({ where: { id: sessionId }, data: { isCurrent: true } });
    await logAudit(
      { actorUserId, action: "SESSION_SET_CURRENT", entityType: "AcademicSession", entityId: sessionId },
      tx
    );
    return session;
  });
}

export async function listFaculties() {
  return prisma.faculty.findMany({ where: { deletedAt: null }, include: { departments: { where: { deletedAt: null } } }, orderBy: { name: "asc" } });
}

export async function createFaculty(name: string, code: string, actorUserId: string) {
  const faculty = await prisma.faculty.create({ data: { name, code } });
  await logAudit({ actorUserId, action: "FACULTY_CREATED", entityType: "Faculty", entityId: faculty.id, newValue: { name, code } });
  return faculty;
}

export async function createDepartment(facultyId: string, name: string, code: string, actorUserId: string) {
  const department = await prisma.department.create({ data: { facultyId, name, code } });
  await logAudit({ actorUserId, action: "DEPARTMENT_CREATED", entityType: "Department", entityId: department.id, newValue: { name, code, facultyId } });
  return department;
}
