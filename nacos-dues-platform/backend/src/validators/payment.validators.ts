import { z } from "zod";

// Deliberately NO amount, duesId, or studentId fields here — the server
// derives every one of those. This schema's smallness IS the security
// control (Section 13).
export const initializePaymentSchema = z.object({
  idempotencyKey: z.string().uuid().optional(),
});

export const verifyPaymentParamsSchema = z.object({
  reference: z.string().trim().min(6).max(100),
});

export const listTransactionsQuerySchema = z.object({
  search: z.string().trim().max(120).optional(),
  status: z
    .enum(["INITIATED", "PENDING", "PROCESSING", "SUCCESS", "FAILED", "ABANDONED", "REVERSED", "REFUNDED", "CANCELLED"])
    .optional(),
  channel: z.enum(["CARD", "BANK", "BANK_TRANSFER", "USSD", "QR", "MOBILE_MONEY", "APPLE_PAY", "EFT", "OTHER"]).optional(),
  sessionId: z.string().uuid().optional(),
  departmentId: z.string().uuid().optional(),
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
});

export const manualCorrectionSchema = z.object({
  newStatus: z.enum(["SUCCESS", "FAILED", "REVERSED", "REFUNDED", "CANCELLED"]),
  reason: z.string().trim().min(10).max(1000),
});

export const receiptVerifyParamsSchema = z.object({
  receiptNumber: z.string().trim().min(5).max(60),
});
