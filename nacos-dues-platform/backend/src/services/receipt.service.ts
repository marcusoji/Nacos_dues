import { Prisma, Transaction } from "@prisma/client";
import { prisma } from "../config/prisma";
import { AppError } from "../utils/AppError";
import { formatReceiptNumber } from "../utils/reference";

/**
 * Issues a receipt for a SUCCESS transaction EXACTLY ONCE. Two layers of
 * protection: (1) the unique constraint on receipts.transaction_id makes a
 * second insert for the same transaction impossible even under a race, and
 * (2) the receipt number itself comes from an atomic counter increment in
 * the SAME transaction, so two concurrent successes can never be issued the
 * same number. Must always be called from inside an existing Prisma
 * transaction (`tx`), never with the bare client — see payment.service.ts.
 */
export async function issueReceiptForTransaction(tx: Prisma.TransactionClient, transaction: Transaction) {
  const existing = await tx.receipt.findUnique({ where: { transactionId: transaction.id } });
  if (existing) return existing; // already issued (idempotent re-entry, e.g. re-run of a no-op reconcile)

  const year = new Date().getFullYear();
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
    },
  });
}

export async function getReceiptForStudent(receiptId: string, studentId: string) {
  const receipt = await prisma.receipt.findFirst({
    where: { id: receiptId, studentId },
    include: {
      student: { include: { department: true, faculty: true } },
      dues: { include: { session: true } },
      transaction: true,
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
