import { z } from "zod";

export const listGraduatesQuerySchema = z.object({
  search: z.string().trim().max(120).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
});

export const grantExtensionSchema = z.object({
  sessionId: z.string().uuid(),
  note: z.string().trim().max(500).optional(),
});
