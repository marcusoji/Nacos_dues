import { z } from "zod";

export const createDuesSchema = z.object({
  sessionId: z.string().uuid(),
  title: z.string().trim().min(3).max(160),
  description: z.string().trim().max(1000).optional(),
  amountNaira: z.coerce.number().positive().max(10_000_000),
  contactRole: z.string().trim().max(80).optional(),
  contactName: z.string().trim().max(160).optional(),
  contactWhatsapp: z.string().trim().max(30).optional(),
  scope: z
    .discriminatedUnion("type", [
      z.object({ type: z.literal("ALL") }),
      z.object({ type: z.literal("FACULTY"), facultyId: z.string().uuid() }),
      z.object({ type: z.literal("DEPARTMENT"), departmentId: z.string().uuid() }),
      z.object({ type: z.literal("LEVEL"), level: z.string().trim().regex(/^\d{3}$/, "Level must look like 400") }),
    ])
    .optional(),
});

export const updateDuesAmountSchema = z.object({
  amountNaira: z.coerce.number().positive().max(10_000_000),
  reason: z.string().trim().min(10).max(500),
});

export const updateDuesContactSchema = z.object({
  contactRole: z.string().trim().max(80).optional(),
  contactName: z.string().trim().max(160).optional(),
  contactWhatsapp: z.string().trim().max(30).optional(),
});

export const createSessionSchema = z.object({
  name: z
    .string()
    .trim()
    .regex(/^\d{4}\/\d{4}$/, "Session name must look like 2026/2027"),
  startDate: z.coerce.date(),
  endDate: z.coerce.date(),
  makeCurrent: z.boolean().optional(),
});
