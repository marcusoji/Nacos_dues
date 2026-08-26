import { z } from "zod";

export const collectionReportQuerySchema = z.object({
  sessionId: z.string().uuid("A valid sessionId is required."),
  groupBy: z.enum(["day", "week", "month"]).default("day"),
});

export const paidUnpaidReportQuerySchema = z.object({
  sessionId: z.string().uuid("A valid sessionId is required."),
});

export const exportQuerySchema = z.object({
  sessionId: z.string().uuid().optional(),
  status: z
    .enum(["INITIATED", "PENDING", "PROCESSING", "SUCCESS", "FAILED", "ABANDONED", "REVERSED", "REFUNDED", "CANCELLED"])
    .optional(),
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
});
