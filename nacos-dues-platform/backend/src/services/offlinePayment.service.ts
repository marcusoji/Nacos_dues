import { Prisma } from "@prisma/client";
import { prisma } from "../config/prisma";
import { AppError } from "../utils/AppError";
import { generateOfflineTicketNumber, generateTransactionReference } from "../utils/reference";
import { pickBestMatchingDues } from "./dues.service";
import { applyGraduationIfEligible } from "./graduation.service";
import { logAudit } from "./audit.service";
import { ActorScope, isWithinScope, offlineClaimScopeWhere } from "../utils/scope";
import { resolveOfflineContact } from "../utils/offlineContact";

function duesScopeLabel(dues: {
  assignments: {
    scopeType: "ALL" | "FACULTY" | "DEPARTMENT" | "LEVEL";
    facultyId: string | null;
    departmentId: string | null;
    faculty?: { name: string } | null;
    department?: { name: string } | null;
    level?: string | null;
  }[];
}, student: { departmentId: string; facultyId: string }): string {
  const department = dues.assignments.find(
    (assignment) => assignment.scopeType === "DEPARTMENT" && assignment.departmentId === student.departmentId
  );
  if (department) return `Department · ${department.department?.name ?? "your department"}`;

  const faculty = dues.assignments.find(
    (assignment) => assignment.scopeType === "FACULTY" && assignment.facultyId === student.facultyId
  );
  if (faculty) return `Faculty · ${faculty.faculty?.name ?? "your faculty"}`;

  const level = dues.assignments.find((assignment) => assignment.scopeType === "LEVEL");
  if (level?.level) return `${level.level} Level`;

  return "All students";
}

/**
 * The offline page needs every dues a student can open a ticket for, across
 * sessions, not just the single best-matching current dues. It also flags
 * dues already paid or already waiting for screening so the UI can disable
 * them instead of letting the student create a duplicate ticket.
 */
export async function listOfflineOptions(studentId: string) {
  const student = await prisma.student.findUnique({
    where: { id: studentId },
    include: { department: true, faculty: true },
  });
  if (!student) throw AppError.notFound("Student profile not found.");

  const [sessions, allDues, paidTransactions, pendingClaims] = await Promise.all([
    prisma.academicSession.findMany({ orderBy: { startDate: "desc" } }),
    prisma.dues.findMany({
      where: { isActive: true, deletedAt: null },
      include: { session: true, assignments: { include: { faculty: true, department: true } } },
      orderBy: { createdAt: "desc" },
    }),
    prisma.transaction.findMany({
      where: { studentId: student.id, status: "SUCCESS" },
      select: { duesId: true },
    }),
    prisma.offlinePaymentClaim.findMany({
      where: { studentId: student.id, status: "PENDING" },
      select: { duesId: true },
    }),
  ]);

  const paidDues = new Set(paidTransactions.map((transaction) => transaction.duesId));
  const pendingDues = new Set(pendingClaims.map((claim) => claim.duesId));

  return {
    student: {
      id: student.id,
      fullName: student.fullName,
      matricNumber: student.matricNumber,
      level: student.level,
      status: student.status,
      hasExtension: student.hasExtension,
      department: student.department.name,
      faculty: student.faculty.name,
    },
    sessions: sessions
      .map((session) => ({
        id: session.id,
        name: session.name,
        isCurrent: session.isCurrent,
        dues: allDues
          .filter((dues) => dues.sessionId === session.id && pickBestMatchingDues([dues], student)?.id === dues.id)
          .map((dues) => ({
            id: dues.id,
            title: dues.title,
            amountKobo: dues.amountKobo.toString(),
            scopeLabel: duesScopeLabel(dues, student),
            alreadyPaid: paidDues.has(dues.id),
            pendingClaim: pendingDues.has(dues.id),
            claimable: !paidDues.has(dues.id) && !pendingDues.has(dues.id),
            contact: resolveOfflineContact(dues, student),
          })),
      }))
      .filter((session) => session.dues.length > 0),
  };
}

/**
 * A student opens an offline-payment ticket from their matric number, the
 * dues they paid offline, and the session they want the receipt for. This
 * creates a PENDING claim only — never a Transaction and never a Receipt.
 * The amount is copied server-side from the selected Dues record.
 */
export async function submitOfflineClaim(input: {
  studentId: string;
  duesId: string;
  sessionId: string;
  notes?: string;
  ctx: { ipAddress?: string; userAgent?: string };
}) {
  const student = await prisma.student.findUnique({
    where: { id: input.studentId },
    include: { department: true, faculty: true },
  });
  if (!student) throw AppError.notFound("Student profile not found.");

  const dues = await prisma.dues.findFirst({
    where: { id: input.duesId, sessionId: input.sessionId, isActive: true, deletedAt: null },
    include: { session: true, assignments: { include: { faculty: true, department: true } } },
  });
  if (!dues) throw AppError.badRequest("That dues is not available for the selected session.", "DUES_NOT_FOUND");

  if (pickBestMatchingDues([dues], student)?.id !== dues.id) {
    throw AppError.forbidden("That dues does not apply to your student record.", "DUES_NOT_APPLICABLE");
  }

  const alreadyPaid = await prisma.transaction.findFirst({
    where: { studentId: student.id, duesId: dues.id, status: "SUCCESS" },
    select: { id: true },
  });
  if (alreadyPaid) throw AppError.conflict("This dues has already been paid.", "ALREADY_PAID");

  const pending = await prisma.offlinePaymentClaim.findFirst({
    where: { studentId: student.id, duesId: dues.id, status: "PENDING" },
    select: { id: true },
  });
  if (pending) throw AppError.conflict("You already have a pending ticket awaiting screening.", "CLAIM_PENDING");

  const ticketNumber = generateOfflineTicketNumber();
  const claim = await prisma.offlinePaymentClaim.create({
    data: {
      studentId: student.id,
      duesId: dues.id,
      sessionId: dues.sessionId,
      ticketNumber,
      amountKobo: dues.amountKobo,
      notes: input.notes,
    },
    include: { dues: { include: { session: true } } },
  });

  await logAudit({
    action: "OFFLINE_TICKET_CREATED",
    actorRole: "STUDENT",
    actorUserId: student.userId ?? undefined,
    entityType: "OfflinePaymentClaim",
    entityId: claim.id,
    newValue: {
      ticketNumber,
      duesId: dues.id,
      sessionId: dues.sessionId,
      amountKobo: dues.amountKobo.toString(),
    },
    ipAddress: input.ctx.ipAddress,
    userAgent: input.ctx.userAgent,
  });

  return { claim, contact: resolveOfflineContact(dues, student) };
}

export async function listOwnClaims(studentId: string) {
  const student = await prisma.student.findUnique({
    where: { id: studentId },
    include: { department: true, faculty: true },
  });

  const claims = await prisma.offlinePaymentClaim.findMany({
    where: { studentId },
    include: {
      dues: { include: { session: true, assignments: { include: { faculty: true, department: true } } } },
      transaction: { include: { receipt: true } },
    },
    orderBy: { submittedAt: "desc" },
  });

  return claims.map((claim) => ({
    ...claim,
    contact: student ? resolveOfflineContact(claim.dues, student) : null,
  }));
}

export async function listClaims(
  scope: ActorScope,
  params: { status?: "PENDING" | "APPROVED" | "REJECTED"; search?: string; page: number; pageSize: number }
) {
  const where: Prisma.OfflinePaymentClaimWhereInput = {
    ...offlineClaimScopeWhere(scope),
    ...(params.status ? { status: params.status } : {}),
    ...(params.search
      ? {
          OR: [
            { student: { fullName: { contains: params.search, mode: "insensitive" } } },
            { student: { matricNumber: { contains: params.search, mode: "insensitive" } } },
            { ticketNumber: { contains: params.search, mode: "insensitive" } },
            { dues: { title: { contains: params.search, mode: "insensitive" } } },
          ],
        }
      : {}),
  };

  const [items, total] = await Promise.all([
    prisma.offlinePaymentClaim.findMany({
      where,
      include: {
        student: { include: { department: true, faculty: true } },
        dues: { include: { session: true } },
        transaction: { include: { receipt: true } },
        reviewedBy: { select: { email: true } },
      },
      orderBy: [{ status: "asc" }, { submittedAt: "asc" }],
      skip: (params.page - 1) * params.pageSize,
      take: params.pageSize,
    }),
    prisma.offlinePaymentClaim.count({ where }),
  ]);
  return { items, total, page: params.page, pageSize: params.pageSize, totalPages: Math.ceil(total / params.pageSize) };
}

/**
 * Screening outcome. Approving is the point where the claim becomes a real,
 * SUCCESS, provider=OFFLINE Transaction — which is what makes it appear in
 * the statement of account, count toward collection, trigger graduation and
 * become eligible for a receipt. Rejecting leaves no Transaction behind.
 */
export async function reviewClaim(input: {
  claimId: string;
  decision: "APPROVE" | "REJECT";
  reviewNotes?: string;
  paidAt?: Date;
  actorUserId: string;
  scope: ActorScope;
  ctx: { ipAddress?: string; userAgent?: string };
}) {
  const result = await prisma.$transaction(async (tx) => {
    const claim = await tx.offlinePaymentClaim.findUnique({
      where: { id: input.claimId },
      include: { student: { select: { departmentId: true, facultyId: true } }, dues: true },
    });
    if (!claim) throw AppError.notFound("Offline payment claim not found.");
    if (!isWithinScope(input.scope, { departmentId: claim.student.departmentId, facultyId: claim.student.facultyId })) {
      throw AppError.notFound("Offline payment claim not found.");
    }
    if (claim.status !== "PENDING") {
      throw AppError.conflict("This claim has already been reviewed.", "CLAIM_ALREADY_REVIEWED");
    }

    // Atomic claim of the review slot: if two admins submit at the same
    // moment, exactly one updateMany matches and the other gets a 409.
    const claimed = await tx.offlinePaymentClaim.updateMany({
      where: { id: claim.id, status: "PENDING" },
      data: {
        status: input.decision === "APPROVE" ? "APPROVED" : "REJECTED",
        reviewedById: input.actorUserId,
        reviewedAt: new Date(),
        reviewNotes: input.reviewNotes,
      },
    });
    if (claimed.count === 0) throw AppError.conflict("This claim has already been reviewed.", "CLAIM_ALREADY_REVIEWED");

    if (input.decision === "REJECT") {
      await logAudit(
        {
          actorUserId: input.actorUserId,
          action: "OFFLINE_CLAIM_REJECTED",
          entityType: "OfflinePaymentClaim",
          entityId: claim.id,
          newValue: { reviewNotes: input.reviewNotes },
          ipAddress: input.ctx.ipAddress,
          userAgent: input.ctx.userAgent,
        },
        tx
      );
      return { claimId: claim.id, transactionId: null as string | null };
    }

    const alreadyPaid = await tx.transaction.findFirst({
      where: { studentId: claim.studentId, duesId: claim.duesId, status: "SUCCESS" },
      select: { id: true },
    });
    if (alreadyPaid) {
      throw AppError.conflict("A successful payment already exists for this dues.", "ALREADY_PAID");
    }

    const paidAt = input.paidAt ?? claim.paymentDate ?? new Date();
    const transaction = await tx.transaction.create({
      data: {
        reference: generateTransactionReference(),
        studentId: claim.studentId,
        duesId: claim.duesId,
        sessionId: claim.sessionId,
        amountKobo: claim.amountKobo,
        status: "SUCCESS",
        provider: "OFFLINE",
        paidAt,
        metadata: {
          source: "OFFLINE_TICKET",
          claimId: claim.id,
          ticketNumber: claim.ticketNumber,
        },
      },
    });

    await tx.paymentEvent.create({
      data: {
        transactionId: transaction.id,
        eventType: "OFFLINE_CLAIM_APPROVED",
        toStatus: "SUCCESS",
        payload: { claimId: claim.id, reviewedById: input.actorUserId },
      },
    });

    await tx.offlinePaymentClaim.update({ where: { id: claim.id }, data: { transactionId: transaction.id } });

    await applyGraduationIfEligible(tx, transaction.studentId, transaction.sessionId);

    await logAudit(
      {
        actorUserId: input.actorUserId,
        action: "OFFLINE_CLAIM_APPROVED",
        entityType: "OfflinePaymentClaim",
        entityId: claim.id,
        newValue: {
          transactionId: transaction.id,
          amountKobo: claim.amountKobo.toString(),
          paidAt: paidAt.toISOString(),
        },
        ipAddress: input.ctx.ipAddress,
        userAgent: input.ctx.userAgent,
      },
      tx
    );

    return { claimId: claim.id, transactionId: transaction.id };
  });

  return result;
}
