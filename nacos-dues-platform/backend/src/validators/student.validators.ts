import { z } from "zod";

export const listStudentsQuerySchema = z.object({
  search: z.string().trim().max(120).optional(),
  departmentId: z.string().uuid().optional(),
  facultyId: z.string().uuid().optional(),
  status: z.enum(["ACTIVE", "GRADUATED", "SUSPENDED", "WITHDRAWN"]).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

export const paginationQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

export const importRowSchema = z.object({
  matricNumber: z.string().trim().min(4).max(20),
  fullName: z.string().trim().min(3).max(120),
  departmentCode: z.string().trim().min(1).max(20),
  facultyCode: z.string().trim().min(1).max(20),
  level: z.string().trim().min(1).max(10),
  email: z.string().email().optional().or(z.literal("")),
});

export const importCommitSchema = z.object({
  rows: z.array(importRowSchema).min(1).max(20000),
  fileName: z.string().min(1).max(255),
});

/**
 * Deliberately looser than importCommitSchema: this endpoint's entire job
 * is to report which rows/fields are wrong, so it must not itself reject a
 * request just because a row is missing a field or has a badly-formatted
 * matric number — that's exactly the case it needs to report back to the
 * admin. It only guards the outer shape (rows must be a present, non-empty
 * array) so a missing/malformed body produces a clean 400 instead of
 * validateStudentImport crashing on `rows.forEach` against undefined.
 */
export const importValidateSchema = z.object({
  rows: z.array(z.record(z.string(), z.unknown())).min(1, "At least one row is required.").max(20000),
});

export const createFacultySchema = z.object({
  name: z.string().trim().min(2).max(120),
  code: z.string().trim().min(1).max(20).toUpperCase(),
});

export const createDepartmentSchema = z.object({
  facultyId: z.string().uuid(),
  name: z.string().trim().min(2).max(120),
  code: z.string().trim().min(1).max(20).toUpperCase(),
});
