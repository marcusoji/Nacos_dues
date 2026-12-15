import { z } from "zod";

// A student opens an offline-payment ticket by selecting the dues they paid
// offline and the session they want the receipt for. The student identity
// comes from the authenticated profile, never from a client-supplied matric
// number, and the amount is copied from the selected Dues row.
export const submitOfflineClaimSchema = z.object({
  sessionId: z.string().uuid(),
  duesId: z.string().uuid(),
  notes: z.string().trim().max(1000).optional(),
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
  // The date the credit actually landed. Defaults to the ticket submission
  // time when omitted.
  paidAt: z.coerce.date().optional(),
});
