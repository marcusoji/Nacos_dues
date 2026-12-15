import crypto from "node:crypto";
import { env } from "../config/env";

/**
 * Transaction references sent to Paystack. Paystack only allows
 * `-`, `.`, `=` and alphanumerics — no underscores. Format:
 *   NACOS-<sessionShort>-<12 random base32 chars>
 * Prefixed and random (not sequential) so references can't be guessed or
 * enumerated to snoop on other students' payment attempts.
 */
export function generateTransactionReference(): string {
  const random = crypto.randomBytes(9).toString("hex").toUpperCase(); // 18 hex chars
  return `${env.RECEIPT_PREFIX}-TXN-${random}`;
}

/**
 * Receipt numbers are sequential-looking and human-readable for print/PDF
 * ("NACOS-2026-000123"), which is what the brief's example URL
 * (/verify/receipt/NC-2026-000123) implies students expect to see. The
 * sequence is scoped per calendar year via a Postgres sequence created in
 * the initial migration (see receipt.service.ts for how the counter is
 * read atomically) — this file only formats the number.
 */
export function formatReceiptNumber(year: number, sequence: number): string {
  return `${env.RECEIPT_PREFIX}-${year}-${String(sequence).padStart(6, "0")}`;
}

/** Short opaque idempotency key student clients can send to prevent a
 * double-tap on "Pay" from creating two INITIATED rows before either reaches
 * Paystack (belt-and-braces on top of the DB-level unique reference). */
export function generateClientIdempotencyKey(): string {
  return crypto.randomUUID();
}

/** Human-readable offline-payment ticket shown to the student and quoted in
 * the WhatsApp evidence message. Random rather than sequential so one ticket
 * number cannot be guessed from another. */
export function generateOfflineTicketNumber(): string {
  return `${env.RECEIPT_PREFIX}-OFF-${crypto.randomBytes(4).toString("hex").toUpperCase()}`;
}
