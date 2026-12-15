import { Prisma, Transaction } from "@prisma/client";
import { prisma } from "../config/prisma";
import { AppError } from "../utils/AppError";
import { formatReceiptNumber } from "../utils/reference";
import { logAudit } from "./audit.service";
import { queuePaymentSuccessEmail } from "./notification.service";
import { ActorScope, isWithinScope, transactionScopeWhere } from "../utils/scope";

/**
 * Issues a receipt for a SUCCESS transaction EXACTLY ONCE. Two layers of
 * protection: (1) the unique constraint on receipts.transaction_id makes a
 * second insert for the same transaction impossible even under a race, and
 * (2) the receipt number itself comes from an atomic counter increment in
 * the SAME transaction, so two concurrent successes can never be issued the
 * same number. Must always be called from inside an existing Prisma
 * transaction (`tx`), never with the bare client — see payment.service.ts.
 *
 * The year normally comes from when the money was actually paid, not from
 * when the row happened to be reconciled, so a January reconciliation of a
 * December payment still lands in the correct session's numbering.
 */
export async function issueReceiptForTransaction(
  tx: Prisma.TransactionClient,
  transaction: Transaction,
  options?: { year?: number; issuedById?: string }
) {
  const existing = await tx.receipt.findUnique({ where: { transactionId: transaction.id } });
  if (existing) return existing; // already issued (idempotent re-entry, e.g. re-run of a no-op reconcile)

  const currentYear = new Date().getFullYear();
  const year = options?.year ?? (transaction.paidAt ? transaction.paidAt.getFullYear() : currentYear);
  const counter = await tx.receiptCounter.upsert({
    where: { year },
    create: { year, value: 1 },
    update: { value: { increment: 1 } },
  });

  const receiptNumber = formatReceiptNumber(year, counter.value);

  return tx.receipt.create({
    data: {
      receiptNumber,
      transactionId: transaction.id,
      studentId: transaction.studentId,
      duesId: transaction.duesId,
      amountKobo: transaction.amountKobo,
      receiptYear: year,
      isBackdated: year !== currentYear,
      issuedById: options?.issuedById,
    },
  });
}

/**
 * Manual issuance, restricted to admins explicitly granted
 * `receipts:issue` (normally SUPER_ADMIN + a named finance officer). This is
 * the only path that can deliberately backdate the year encoded in the
 * receipt number, which is why it is step-up gated and audited separately
 * from automatic issuance.
 */
export async function issueReceiptManually(input: {
  transactionId: string;
  sessionId?: string;
  receiptYear?: number;
  reason: string;
  actorUserId: string;
  scope: ActorScope;
  ctx: { ipAddress?: string; userAgent?: string };
}) {
  const receipt = await prisma.$transaction(async (tx) => {
    const transaction = await tx.transaction.findUnique({
      where: { id: input.transactionId },
      include: { student: { select: { departmentId: true, facultyId: true } }, dues: { include: { session: true } } },
    });
    if (!transaction) throw AppError.notFound("Transaction not found.");
    if (
      !isWithinScope(input.scope, {
        departmentId: transaction.student.departmentId,
        facultyId: transaction.student.facultyId,
      })
    ) {
      throw AppError.notFound("Transaction not found.");
    }
    if (transaction.status !== "SUCCESS") {
      throw AppError.badRequest("A receipt can only be issued for a SUCCESS transaction.", "TRANSACTION_NOT_SUCCESSFUL");
    }
    if (input.sessionId && input.sessionId !== transaction.sessionId) {
      throw AppError.badRequest("The selected session does not match this transaction.", "SESSION_MISMATCH");
    }

    const existing = await tx.receipt.findUnique({ where: { transactionId: transaction.id } });
    if (existing) {
      throw AppError.conflict(`A receipt (${existing.receiptNumber}) has already been issued for this payment.`, "RECEIPT_EXISTS");
    }

    const currentYear = new Date().getFullYear();
    const year = input.receiptYear ?? transaction.dues.session.startDate.getFullYear();
    if (year > currentYear) {
      throw AppError.badRequest("A receipt cannot be issued for a future year.", "INVALID_RECEIPT_YEAR");
    }

    const receipt = await issueReceiptForTransaction(tx, transaction, { year, issuedById: input.actorUserId });

    await logAudit(
      {
        actorUserId: input.actorUserId,
        action: "RECEIPT_ISSUED_MANUALLY",
        entityType: "Receipt",
        entityId: receipt.id,
        newValue: {
          receiptNumber: receipt.receiptNumber,
          transactionId: transaction.id,
          receiptYear: year,
          isBackdated: year !== currentYear,
          reason: input.reason,
        },
        ipAddress: input.ctx.ipAddress,
        userAgent: input.ctx.userAgent,
      },
      tx
    );

    return receipt;
  });

  await queuePaymentSuccessEmail(receipt.transactionId).catch(() => undefined);
  return receipt;
}

export async function listPendingReceipts(scope: ActorScope, params: { sessionId?: string; page: number; pageSize: number }) {
  const where: Prisma.TransactionWhereInput = {
    status: "SUCCESS",
    receipt: null,
    ...transactionScopeWhere(scope),
    ...(params.sessionId ? { sessionId: params.sessionId } : {}),
  };
  const [items, total] = await Promise.all([
    prisma.transaction.findMany({
      where,
      include: {
        student: { include: { department: true, faculty: true } },
        dues: { include: { session: true } },
      },
      orderBy: { paidAt: "desc" },
      skip: (params.page - 1) * params.pageSize,
      take: params.pageSize,
    }),
    prisma.transaction.count({ where }),
  ]);
  return { items, total, page: params.page, pageSize: params.pageSize, totalPages: Math.ceil(total / params.pageSize) };
}

export async function listIssuedReceipts(scope: ActorScope, params: { sessionId?: string; page: number; pageSize: number }) {
  const where: Prisma.ReceiptWhereInput = {
    ...(scope.scopeType === "DEPARTMENT" && scope.departmentId ? { student: { departmentId: scope.departmentId } } : {}),
    ...(scope.scopeType === "FACULTY" && scope.facultyId ? { student: { facultyId: scope.facultyId } } : {}),
    ...(params.sessionId ? { transaction: { sessionId: params.sessionId } } : {}),
  };
  const [items, total] = await Promise.all([
    prisma.receipt.findMany({
      where,
      include: {
        student: { include: { department: true, faculty: true } },
        dues: { include: { session: true } },
        transaction: { select: { paidAt: true, provider: true, channel: true } },
        issuedBy: { select: { email: true } },
      },
      orderBy: { issuedAt: "desc" },
      skip: (params.page - 1) * params.pageSize,
      take: params.pageSize,
    }),
    prisma.receipt.count({ where }),
  ]);
  return { items, total, page: params.page, pageSize: params.pageSize, totalPages: Math.ceil(total / params.pageSize) };
}

export async function getReceiptForStudent(receiptId: string, studentId: string) {
  const receipt = await prisma.receipt.findFirst({
    where: { id: receiptId, studentId },
    include: {
      student: { include: { department: true, faculty: true } },
      dues: { include: { session: true } },
      transaction: true,
      issuedBy: { select: { email: true } },
    },
  });
  if (!receipt) throw AppError.notFound("Receipt not found.");
  return receipt;
}

export async function listOwnReceipts(studentId: string) {
  return prisma.receipt.findMany({
    where: { studentId },
    include: { dues: { include: { session: true } } },
    orderBy: { issuedAt: "desc" },
  });
}

export function maskName(fullName: string): string {
  const parts = fullName.trim().split(/\s+/);
  return parts
    .map((p) => (p.length <= 2 ? p[0] + "*" : p[0] + "*".repeat(p.length - 2) + p[p.length - 1]))
    .join(" ");
}

export function maskMatric(matric: string): string {
  const len = matric.length;
  // Guard every branch against String.prototype.repeat()'s hard requirement
  // that its argument be >= 0 — a naive `length - 6` (or similar) goes
  // negative for anything shorter than 6 characters and throws a
  // RangeError. Matric numbers as short as 4 characters are valid input
  // (see the min(4) constraint in validators/auth.validators.ts and
  // validators/student.validators.ts), so this path is genuinely
  // reachable from the public, unauthenticated verify endpoint — not just
  // a theoretical edge case.
  if (len <= 2) return "*".repeat(len);
  if (len <= 6) return matric[0] + "*".repeat(len - 1);
  return matric.slice(0, 3) + "*".repeat(len - 6) + matric.slice(-3);
}

/**
 * Public verification — Section 23: only safe, masked information, no
 * email/phone/internal IDs/admin data. Deliberately returns the exact same
 * "not found" shape for a wrong number, a revoked receipt's raw lookup, and
 * a malformed number, so the endpoint can't be used to distinguish valid-
 * but-revoked from never-existed (on top of the rate limiting in
 * middleware/rateLimiter.ts that already blunts enumeration attempts).
 */
export async function verifyReceiptPublic(receiptNumber: string) {
  const receipt = await prisma.receipt.findUnique({
    where: { receiptNumber },
    include: {
      student: true,
      dues: { include: { session: true } },
      transaction: { select: { channel: true, paidAt: true, status: true } },
    },
  });

  if (!receipt) {
    return { found: false as const };
  }

  return {
    found: true as const,
    receiptNumber: receipt.receiptNumber,
    studentName: maskName(receipt.student.fullName),
    matricNumber: maskMatric(receipt.student.matricNumber),
    duesTitle: receipt.dues.title,
    session: receipt.dues.session.name,
    amountKobo: receipt.amountKobo.toString(),
    currency: "NGN",
    paymentDate: receipt.transaction.paidAt,
    paymentMethod: receipt.transaction.channel,
    status: receipt.revokedAt ? ("REVOKED" as const) : ("VERIFIED" as const),
    issuedAt: receipt.issuedAt,
  };
}
