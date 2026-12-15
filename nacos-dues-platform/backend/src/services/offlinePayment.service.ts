import { Prisma } from "@prisma/client";
import { prisma } from "../config/prisma";
import { AppError } from "../utils/AppError";
import { generateTransactionReference } from "../utils/reference";
import { evaluatePaymentEligibility } from "../utils/graduation";
import { resolveApplicableDues } from "./dues.service";
import { applyGraduationIfEligible } from "./graduation.service";
import { logAudit } from "./audit.service";
import { ActorScope, isWithinScope, offlineClaimScopeWhere } from "../utils/scope";

/**
 * A student declares "I already paid at the bank / by transfer". This creates
 * a PENDING claim only — never a Transaction and never a Receipt. The amount
 * is copied server-side from the applicable Dues record; a student cannot
 * declare their own amount.
 */
export async function submitOfflineClaim(input: {
  studentId: string;
  sessionId?: string;
  paymentDate: Date;
  bankName: string;
  depositorName: string;
  paymentReference: string;
  notes?: string;
  proofUrl?: string;
  ctx: { ipAddress?: string; userAgent?: string };
}) {
  const student = await prisma.student.findUnique({ where: { id: input.studentId } });
  if (!student) throw AppError.notFound("Student profile not found.");

  const eligibility = evaluatePaymentEligibility(student);
  if (!eligibility.allowed) {
    throw AppError.forbidden("Your student record is not eligible to submit a payment claim.", eligibility.reason);
  }

  const session = input.sessionId
    ? await prisma.academicSession.findUnique({ where: { id: input.sessionId } })
    : await prisma.academicSession.findFirst({ where: { isCurrent: true } });
  if (!session) throw AppError.badRequest("No academic session is currently active.", "NO_ACTIVE_SESSION");

  if (student.status === "GRADUATED" && student.hasExtension && student.extensionSessionId && student.extensionSessionId !== session.id) {
    throw AppError.forbidden("Your extension applies to a different academic session.", "EXTENSION_SESSION_MISMATCH");
  }

  const dues = await resolveApplicableDues(student, session.id);
  if (!dues) throw AppError.badRequest("There are no dues configured for this session.", "NO_APPLICABLE_DUES");

  const alreadyPaid = await prisma.transaction.findFirst({
    where: { studentId: student.id, duesId: dues.id, status: "SUCCESS" },
    select: { id: true },
  });
  if (alreadyPaid) throw AppError.conflict("This dues has already been paid.", "ALREADY_PAID");

  const pending = await prisma.offlinePaymentClaim.findFirst({
    where: { studentId: student.id, duesId: dues.id, status: "PENDING" },
    select: { id: true },
  });
  if (pending) throw AppError.conflict("You already have a pending claim awaiting screening.", "CLAIM_PENDING");

  const claim = await prisma.offlinePaymentClaim.create({
    data: {
      studentId: student.id,
      duesId: dues.id,
      sessionId: session.id,
      amountKobo: dues.amountKobo,
      paymentDate: input.paymentDate,
      bankName: input.bankName,
      depositorName: input.depositorName,
      paymentReference: input.paymentReference,
      notes: input.notes,
      proofUrl: input.proofUrl,
    },
  });

  await logAudit({
    action: "OFFLINE_CLAIM_SUBMITTED",
    actorRole: "STUDENT",
    actorUserId: student.userId ?? undefined,
    entityType: "OfflinePaymentClaim",
    entityId: claim.id,
    newValue: {
      duesId: dues.id,
      sessionId: session.id,
      amountKobo: dues.amountKobo.toString(),
      paymentReference: input.paymentReference,
    },
    ipAddress: input.ctx.ipAddress,
    userAgent: input.ctx.userAgent,
  });

  return claim;
}

export async function listOwnClaims(studentId: string) {
  return prisma.offlinePaymentClaim.findMany({
    where: { studentId },
    include: { dues: { include: { session: true } }, transaction: { include: { receipt: true } } },
    orderBy: { submittedAt: "desc" },
  });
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
            { paymentReference: { contains: params.search, mode: "insensitive" } },
            { bankName: { contains: params.search, mode: "insensitive" } },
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

    const paidAt = input.paidAt ?? claim.paymentDate;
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
          source: "OFFLINE_CLAIM",
          claimId: claim.id,
          bankName: claim.bankName,
          depositorName: claim.depositorName,
          paymentReference: claim.paymentReference,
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
