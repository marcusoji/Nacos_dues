import { Prisma } from "@prisma/client";
import { prisma } from "../config/prisma";
import { AppError } from "../utils/AppError";
import { isGraduatingLevel } from "../utils/graduation";
import { ActorScope, isWithinScope } from "../utils/scope";
import { logAudit } from "./audit.service";

/**
 * Called inside the same DB transaction that records a SUCCESS payment.
 * A 400-level student becomes a graduate the moment their 400-level dues
 * payment succeeds — but only once, and never for a suspended/withdrawn
 * record. Returns true when the transition actually happened.
 */
export async function applyGraduationIfEligible(tx: Prisma.TransactionClient, studentId: string, sessionId?: string): Promise<boolean> {
  const student = await tx.student.findUnique({
    where: { id: studentId },
    select: { id: true, level: true, status: true },
  });
  if (!student) return false;
  if (student.status !== "ACTIVE") return false;
  if (!isGraduatingLevel(student.level)) return false;

  await tx.student.update({
    where: { id: studentId },
    data: { status: "GRADUATED", graduatedAt: new Date(), graduationSessionId: sessionId ?? null },
  });
  await logAudit(
    {
      action: "STUDENT_AUTO_GRADUATED",
      actorRole: "SYSTEM",
      entityType: "Student",
      entityId: studentId,
      oldValue: { status: student.status, level: student.level },
      newValue: { status: "GRADUATED" },
      reason: "400-level dues paid",
    },
    tx
  );
  return true;
}

/** Grants a spill-over extension so a graduate can keep paying dues. */
export async function grantGraduateExtension(input: {
  studentId: string;
  sessionId: string;
  note?: string;
  actorUserId: string;
  scope: ActorScope;
  ctx: { ipAddress?: string; userAgent?: string };
}) {
  const student = await prisma.student.findUnique({ where: { id: input.studentId } });
  if (!student) throw AppError.notFound("Student not found.");
  if (!isWithinScope(input.scope, { departmentId: student.departmentId, facultyId: student.facultyId })) {
    throw AppError.notFound("Student not found.");
  }
  if (student.status !== "GRADUATED") {
    throw AppError.badRequest(
      "Extensions can only be granted to a student who has already graduated.",
      "NOT_GRADUATED"
    );
  }

  const session = await prisma.academicSession.findUnique({ where: { id: input.sessionId } });
  if (!session) throw AppError.badRequest("Session not found.", "INVALID_SESSION");

  return prisma.$transaction(async (tx) => {
    const updated = await tx.student.update({
      where: { id: input.studentId },
      data: {
        hasExtension: true,
        extensionSessionId: input.sessionId,
        extensionNote: input.note?.trim() || null,
      },
    });
    await logAudit(
      {
        actorUserId: input.actorUserId,
        action: "GRADUATE_EXTENSION_GRANTED",
        entityType: "Student",
        entityId: input.studentId,
        oldValue: { hasExtension: student.hasExtension, extensionSessionId: student.extensionSessionId },
        newValue: { hasExtension: true, extensionSessionId: input.sessionId, sessionName: session.name, note: input.note },
        ipAddress: input.ctx.ipAddress,
        userAgent: input.ctx.userAgent,
      },
      tx
    );
    return updated;
  });
}

export async function revokeGraduateExtension(input: {
  studentId: string;
  actorUserId: string;
  scope: ActorScope;
  ctx: { ipAddress?: string; userAgent?: string };
}) {
  const student = await prisma.student.findUnique({ where: { id: input.studentId } });
  if (!student) throw AppError.notFound("Student not found.");
  if (!isWithinScope(input.scope, { departmentId: student.departmentId, facultyId: student.facultyId })) {
    throw AppError.notFound("Student not found.");
  }
  if (!student.hasExtension) throw AppError.badRequest("This student has no active extension.", "NO_EXTENSION");

  return prisma.$transaction(async (tx) => {
    const updated = await tx.student.update({
      where: { id: input.studentId },
      data: { hasExtension: false, extensionSessionId: null, extensionNote: null },
    });
    await logAudit(
      {
        actorUserId: input.actorUserId,
        action: "GRADUATE_EXTENSION_REVOKED",
        entityType: "Student",
        entityId: input.studentId,
        oldValue: { hasExtension: true, extensionSessionId: student.extensionSessionId },
        newValue: { hasExtension: false },
        ipAddress: input.ctx.ipAddress,
        userAgent: input.ctx.userAgent,
      },
      tx
    );
    return updated;
  });
}

export async function listGraduates(scopeWhere: Prisma.StudentWhereInput, params: { search?: string; page: number; pageSize: number }) {
  const where: Prisma.StudentWhereInput = {
    ...scopeWhere,
    deletedAt: null,
    status: "GRADUATED",
    ...(params.search
      ? {
          OR: [
            { fullName: { contains: params.search, mode: "insensitive" } },
            { matricNumber: { contains: params.search, mode: "insensitive" } },
          ],
        }
      : {}),
  };
  const [items, total] = await Promise.all([
    prisma.student.findMany({
      where,
      include: {
        department: true,
        faculty: true,
        extensionSession: true,
        user: { select: { email: true } },
        receipts: { select: { id: true, receiptNumber: true, issuedAt: true }, orderBy: { issuedAt: "desc" }, take: 1 },
      },
      orderBy: { graduatedAt: "desc" },
      skip: (params.page - 1) * params.pageSize,
      take: params.pageSize,
    }),
    prisma.student.count({ where }),
  ]);
  return { items, total, page: params.page, pageSize: params.pageSize, totalPages: Math.ceil(total / params.pageSize) };
}
