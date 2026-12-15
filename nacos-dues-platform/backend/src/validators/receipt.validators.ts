import { z } from "zod";

/**
 * Manual receipt issuance. `receiptYear` is the backdating control: a selected
 * admin issuing a receipt for 2024/2025 can pass 2024 even though the receipt
 * is being created today. When omitted, the year is derived from the session
 * being referenced, then from the current year.
 */
export const issueReceiptSchema = z.object({
  transactionId: z.string().uuid(),
  sessionId: z.string().uuid().optional(),
  receiptYear: z.coerce.number().int().min(2000).max(2100).optional(),
  reason: z.string().trim().min(10).max(500),
});

export const listPendingReceiptsQuerySchema = z.object({
  sessionId: z.string().uuid().optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
});

export const listIssuedReceiptsQuerySchema = z.object({
  sessionId: z.string().uuid().optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
});
