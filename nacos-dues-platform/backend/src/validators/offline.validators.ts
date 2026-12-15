import { z } from "zod";

// A student submits a claim that they already paid at the bank / by direct
// transfer. Deliberately no amount field — the server copies the amount from
// the applicable Dues record, exactly like the online payment flow.
export const submitOfflineClaimSchema = z.object({
  sessionId: z.string().uuid().optional(),
  paymentDate: z.coerce.date({ errorMap: () => ({ message: "A valid payment date is required." }) }),
  bankName: z.string().trim().min(2).max(120),
  depositorName: z.string().trim().min(2).max(160),
  paymentReference: z.string().trim().min(3).max(120),
  notes: z.string().trim().max(1000).optional(),
  proofUrl: z.string().trim().url().max(2000).optional(),
});

export const listOfflineClaimsQuerySchema = z.object({
  status: z.enum(["PENDING", "APPROVED", "REJECTED"]).optional(),
  search: z.string().trim().max(120).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
});

export const reviewOfflineClaimSchema = z.object({
  decision: z.enum(["APPROVE", "REJECT"]),
  reviewNotes: z.string().trim().max(1000).optional(),
  // The date the credit actually landed. Defaults to the student's stated
  // payment date when omitted.
  paidAt: z.coerce.date().optional(),
});
