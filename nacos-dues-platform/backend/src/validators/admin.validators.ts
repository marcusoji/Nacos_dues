import { z } from "zod";
import { ROLES } from "../constants/permissions";

const assignableAdminRole = z.enum([ROLES.ADMIN, ROLES.FINANCE_OFFICER, ROLES.SUPER_ADMIN]);

export const optionalSessionQuerySchema = z.object({
  sessionId: z.string().uuid().optional(),
});

export const requiredSessionQuerySchema = z.object({
  sessionId: z.string().uuid("A valid sessionId is required."),
});

export const paymentsOverTimeQuerySchema = z.object({
  sessionId: z.string().uuid("A valid sessionId is required."),
  days: z.coerce.number().int().min(1).max(365).default(30),
});

const adminScopeSchema = z.discriminatedUnion("scopeType", [
  z.object({ scopeType: z.literal("ALL") }),
  z.object({ scopeType: z.literal("FACULTY"), facultyId: z.string().uuid() }),
  z.object({ scopeType: z.literal("DEPARTMENT"), departmentId: z.string().uuid() }),
]);

export const createAdminSchema = z.object({
  email: z.string().email().max(255).toLowerCase(),
  temporaryPassword: z.string().min(10).max(128),
  role: assignableAdminRole,
  scope: adminScopeSchema.optional(),
});

export const updateAdminScopeSchema = adminScopeSchema;

export const setAdminPermissionsSchema = z.object({
  permissionCodes: z.array(z.string().trim().min(1).max(100)).max(20),
});

export const changeAdminRoleSchema = z.object({
  role: assignableAdminRole,
});

export const runReconciliationSchema = z
  .object({
    from: z.coerce.date({ errorMap: () => ({ message: "A valid 'from' date is required." }) }),
    to: z.coerce.date({ errorMap: () => ({ message: "A valid 'to' date is required." }) }),
  })
  .refine((data) => data.from <= data.to, { message: "'from' must be on or before 'to'.", path: ["from"] });

export const listAuditLogsQuerySchema = z.object({
  action: z.string().trim().max(100).optional(),
  entityType: z.string().trim().max(100).optional(),
  actorUserId: z.string().uuid().optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
});

export const listSecurityEventsQuerySchema = z.object({
  severity: z.enum(["LOW", "MEDIUM", "HIGH", "CRITICAL"]).optional(),
  // Deliberately NOT z.coerce.boolean() — that coerces via JS's Boolean()
  // constructor, where Boolean("false") is true (any non-empty string is
  // truthy), which would make ?resolved=false silently mean "resolved".
  resolved: z
    .enum(["true", "false"])
    .optional()
    .transform((v) => (v === undefined ? undefined : v === "true")),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
});
