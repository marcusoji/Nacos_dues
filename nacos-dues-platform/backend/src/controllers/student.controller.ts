import { Request, Response } from "express";
import { z } from "zod";
import { asyncHandler } from "../utils/asyncHandler";
import * as studentService from "../services/student.service";
import { AppError } from "../utils/AppError";
import { listStudentsQuerySchema } from "../validators/student.validators";
import { actorScopeFromUser } from "../utils/scope";

type ListStudentsQuery = z.infer<typeof listStudentsQuerySchema>;

function requestCtx(req: Request) {
  return { ipAddress: req.ip, userAgent: req.get("user-agent") ?? undefined };
}

// --- Self-service (student) ---
export const getOwnProfile = asyncHandler(async (req: Request, res: Response) => {
  const profile = await studentService.getOwnProfile(req.user!.studentId!);
  res.status(200).json({ student: profile });
});

export const getDashboard = asyncHandler(async (req: Request, res: Response) => {
  const summary = await studentService.getDashboardSummary(req.user!.studentId!);
  res.status(200).json(summary);
});

export const getOwnHistory = asyncHandler(async (req: Request, res: Response) => {
  const { page, pageSize } = req.query as unknown as { page: number; pageSize: number };
  const history = await studentService.getOwnTransactionHistory(req.user!.studentId!, page, pageSize);
  res.status(200).json(history);
});

// --- Admin ---
export const listStudents = asyncHandler(async (req: Request, res: Response) => {
  const result = await studentService.listStudents(req.query as unknown as ListStudentsQuery, actorScopeFromUser(req.user));
  res.status(200).json(result);
});

export const validateImport = asyncHandler(async (req: Request, res: Response) => {
  // req.body.rows is validated only at the "is an array of objects" level
  // (see importValidateSchema) — validateStudentImport is what actually
  // checks each row's fields and reports problems back to the caller, so
  // the cast here doesn't skip validation, it hands off to the function
  // whose entire job is exactly that.
  const result = await studentService.validateStudentImport(req.body.rows as studentService.StudentImportRow[]);
  res.status(200).json(result);
});

export const commitImport = asyncHandler(async (req: Request, res: Response) => {
  if (!req.user) throw AppError.unauthorized();
  const batch = await studentService.commitStudentImport({
    rows: req.body.rows,
    fileName: req.body.fileName,
    uploadedByUserId: req.user.sub,
    ctx: requestCtx(req),
  });
  res.status(201).json({ batch });
});
