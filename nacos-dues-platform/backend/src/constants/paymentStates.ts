import { TransactionStatus } from "@prisma/client";

/**
 * The complete legal transition graph for a transaction's lifecycle.
 * Nothing in this codebase should ever write `transaction.status = X`
 * directly — every write goes through `assertValidTransition()` below,
 * called from payment.service.ts. This is what "never allow arbitrary
 * status changes" (Section 10 of the brief) actually means in code.
 *
 *   INITIATED  -> PENDING     (Paystack initialize succeeded)
 *   INITIATED  -> FAILED      (the call to Paystack's initialize endpoint itself failed)
 *   INITIATED  -> CANCELLED   (student backed out before reaching Paystack)
 *   PENDING    -> PROCESSING  (Paystack has the payment, still confirming — e.g. transfer in flight)
 *   PENDING    -> SUCCESS     (verified success, no intermediate processing step)
 *   PENDING    -> FAILED
 *   PENDING    -> ABANDONED   (expired with no customer action — swept by a scheduled job)
 *   PROCESSING -> SUCCESS
 *   PROCESSING -> FAILED
 *   SUCCESS    -> REVERSED    (chargeback / dispute)
 *   SUCCESS    -> REFUNDED    (admin-initiated refund)
 *
 * FAILED, ABANDONED, CANCELLED, REVERSED, REFUNDED are terminal: a student
 * retrying payment always creates a NEW transaction row with a new
 * reference. We never resurrect a dead transaction — that preserves a
 * truthful history of every attempt.
 */
export const TRANSACTION_TRANSITIONS: Record<TransactionStatus, TransactionStatus[]> = {
  INITIATED: ["PENDING", "FAILED", "CANCELLED"],
  PENDING: ["PROCESSING", "SUCCESS", "FAILED", "ABANDONED"],
  PROCESSING: ["SUCCESS", "FAILED"],
  SUCCESS: ["REVERSED", "REFUNDED"],
  FAILED: [],
  ABANDONED: [],
  REVERSED: [],
  REFUNDED: [],
  CANCELLED: [],
};

export class InvalidTransitionError extends Error {
  constructor(from: TransactionStatus, to: TransactionStatus) {
    super(`Illegal transaction state transition: ${from} -> ${to}`);
    this.name = "InvalidTransitionError";
  }
}

export function assertValidTransition(from: TransactionStatus, to: TransactionStatus): void {
  if (from === to) return; // idempotent no-op, e.g. duplicate webhook re-confirming SUCCESS
  const allowed = TRANSACTION_TRANSITIONS[from] ?? [];
  if (!allowed.includes(to)) {
    throw new InvalidTransitionError(from, to);
  }
}

export const TERMINAL_STATUSES: TransactionStatus[] = [
  "FAILED",
  "ABANDONED",
  "REVERSED",
  "REFUNDED",
  "CANCELLED",
];

export const isTerminal = (status: TransactionStatus): boolean =>
  TERMINAL_STATUSES.includes(status);

/**
 * Maps a Paystack `data.status` value (from verify or webhook payloads) to
 * our internal TransactionStatus. Paystack itself only reports success /
 * failed / abandoned — PROCESSING and REVERSED/REFUNDED are states *we*
 * derive from other signals (see payment.service.ts).
 */
export function mapPaystackStatus(paystackStatus: string): TransactionStatus {
  switch (paystackStatus) {
    case "success":
      return "SUCCESS";
    case "failed":
      return "FAILED";
    case "abandoned":
      return "ABANDONED";
    case "pending":
    case "ongoing":
    case "processing":
      return "PROCESSING";
    default:
      // Unknown value from Paystack: never silently assume success. Land on
      // PROCESSING and let a human/reconciliation job investigate.
      return "PROCESSING";
  }
}
