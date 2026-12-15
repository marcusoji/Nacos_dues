import { Prisma } from "@prisma/client";
import { prisma } from "../config/prisma";
import { env } from "../config/env";
import { AppError } from "../utils/AppError";
import { hashPassword } from "../utils/password";
import { logAudit } from "./audit.service";
import { createStudentUser } from "./studentAccount.service";
import { resolveApplicableDues } from "./dues.service";
import { evaluatePaymentEligibility } from "../utils/graduation";
import { ActorScope, studentScopeWhere } from "../utils/scope";

export async function getOwnProfile(studentId: string) {
  const student = await prisma.student.findUnique({
    where: { id: studentId },
    include: { department: true, faculty: true, extensionSession: true, user: { select: { email: true, phone: true, mfaEnabled: true } } },
  });
  if (!student) throw AppError.notFound("Student profile not found.");
  return student;
}

/**
 * The single query that powers the student dashboard: current session's
 * applicable dues, whether it's been paid, and the most recent transaction
 * (if any) so the UI can show "pending" / "failed, retry" states correctly
 * instead of just a flat paid/unpaid boolean.
 */
export async function getDashboardSummary(studentId: string) {
  const student = await prisma.student.findUniqueOrThrow({
    where: { id: studentId },
    include: { department: true, faculty: true, extensionSession: true },
  });

  const eligibility = evaluatePaymentEligibility(student);
  const isGraduate = student.status === "GRADUATED";
  const base = {
    isGraduate,
    hasExtension: student.hasExtension,
    graduatedAt: student.graduatedAt,
    extensionSession: student.extensionSession,
    canPay: eligibility.allowed,
    paymentBlockedReason: eligibility.allowed ? null : eligibility.reason,
  };

  const currentSession = await prisma.academicSession.findFirst({ where: { isCurrent: true } });
  if (!currentSession) {
    return { student, currentSession: null, dues: null, latestTransaction: null, isPaid: false, ...base };
  }

  // A graduate's extension is tied to one session. If that session is not the
  // current one, there is nothing to pay now — don't show the current
  // session's dues and then reject the charge at initialize time.
  if (
    student.status === "GRADUATED" &&
    student.hasExtension &&
    student.extensionSessionId &&
    student.extensionSessionId !== currentSession.id
  ) {
    return {
      student,
      currentSession,
      dues: null,
      latestTransaction: null,
      isPaid: false,
      ...base,
      canPay: false,
      paymentBlockedReason: "EXTENSION_SESSION_MISMATCH" as const,
    };
  }

  const dues = await resolveApplicableDues(student, currentSession.id);
  if (!dues) {
    return { student, currentSession, dues: null, latestTransaction: null, isPaid: false, ...base };
  }

  const transactions = await prisma.transaction.findMany({
    where: { studentId, duesId: dues.id },
    orderBy: { createdAt: "desc" },
    take: 5,
    include: { receipt: true },
  });

  const successTx = transactions.find((t) => t.status === "SUCCESS");

  return {
    student,
    currentSession,
    dues,
    latestTransaction: transactions[0] ?? null,
    recentTransactions: transactions,
    isPaid: Boolean(successTx),
    receipt: successTx?.receipt ?? null,
    ...base,
  };
}

export async function getOwnTransactionHistory(studentId: string, page: number, pageSize: number) {
  const [items, total] = await Promise.all([
    prisma.transaction.findMany({
      where: { studentId },
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * pageSize,
      take: pageSize,
      include: { dues: { select: { title: true } }, receipt: { select: { receiptNumber: true } } },
    }),
    prisma.transaction.count({ where: { studentId } }),
  ]);
  return { items, total, page, pageSize, totalPages: Math.ceil(total / pageSize) };
}

// ---------------------------------------------------------------------------
// Admin: listing, search/filter, pagination (Section 24/32 — never load
// thousands of rows into the browser at once).
// ---------------------------------------------------------------------------
export async function listStudents(
  params: {
    search?: string;
    departmentId?: string;
    facultyId?: string;
    status?: string;
    page: number;
    pageSize: number;
  },
  scope?: ActorScope
) {
  const where: Prisma.StudentWhereInput = {
    ...(scope ? studentScopeWhere(scope) : {}),
    ...(params.search
      ? {
          OR: [
            { fullName: { contains: params.search, mode: "insensitive" as const } },
            { matricNumber: { contains: params.search, mode: "insensitive" as const } },
          ],
        }
      : {}),
    ...(params.departmentId ? { departmentId: params.departmentId } : {}),
    ...(params.facultyId ? { facultyId: params.facultyId } : {}),
    ...(params.status ? { status: params.status as "ACTIVE" | "GRADUATED" | "SUSPENDED" | "WITHDRAWN" } : {}),
    deletedAt: null,
  };

  const [items, total] = await Promise.all([
    prisma.student.findMany({
      where,
      include: { department: true, faculty: true, user: { select: { email: true, status: true } } },
      orderBy: { createdAt: "desc" },
      skip: (params.page - 1) * params.pageSize,
      take: params.pageSize,
    }),
    prisma.student.count({ where }),
  ]);

  return { items, total, page: params.page, pageSize: params.pageSize, totalPages: Math.ceil(total / params.pageSize) };
}

export interface StudentImportRow {
  matricNumber: string;
  fullName: string;
  departmentCode: string;
  facultyCode: string;
  level: string;
  email?: string;
}

export interface ImportRowError {
  row: number;
  field: string;
  message: string;
}

/**
 * Two-phase import (Section 18): VALIDATE first, return a full error report,
 * only COMMIT once the admin explicitly confirms. `commit=false` never
 * writes to the students table.
 */
export async function validateStudentImport(rows: StudentImportRow[]) {
  const errors: ImportRowError[] = [];
  const seenMatric = new Set<string>();
  const departments = await prisma.department.findMany({ include: { faculty: true } });
  // Explicit tuple return type on the map callback below is required, not
  // decorative: without it, TS widens `[key, d]` to a plain (string | Department)[]
  // array instead of a [string, Department] tuple, which silently breaks
  // Map's key/value type inference (this exact pattern caused a real bug —
  // see the .get() usage in commitStudentImport below, where it degraded
  // the resolved value's type to `{}` and would have compiled a broken
  // property access). The value type is also spelled out explicitly
  // (rather than leaning on `typeof d`) so the Map's type doesn't depend
  // on how well inference threads through the query in every environment.
  type DepartmentWithFaculty = Prisma.DepartmentGetPayload<{ include: { faculty: true } }>;
  const deptByCode = new Map<string, DepartmentWithFaculty>(
    departments.map((d): [string, DepartmentWithFaculty] => [`${d.faculty.code}:${d.code}`, d])
  );

  const existingMatrics = new Set(
    (await prisma.student.findMany({ select: { matricNumber: true } })).map((s) => s.matricNumber)
  );

  // The route only validates that `rows` is an array of objects (see
  // importValidateSchema's comment for why) — it does NOT guarantee any
  // individual field is actually a string, since that's exactly what this
  // function exists to check and report. A direct API call (as opposed to
  // this codebase's own CSV-parsing frontend, which always produces
  // strings) could send a numeric or null matricNumber; calling .trim() on
  // that without coercing first would throw instead of reporting a clean
  // row-level error. String(undefined/null) below intentionally becomes
  // the literal text "undefined"/"null" rather than "", so a genuinely
  // missing field still fails the emptiness check further down rather than
  // silently passing.
  const normalizedRows = rows.map((row) => ({
    matricNumber: row.matricNumber == null ? "" : String(row.matricNumber),
    fullName: row.fullName == null ? "" : String(row.fullName),
    departmentCode: row.departmentCode == null ? "" : String(row.departmentCode),
    facultyCode: row.facultyCode == null ? "" : String(row.facultyCode),
    level: row.level == null ? "" : String(row.level),
  }));

  normalizedRows.forEach((row, i) => {
    const rowNum = i + 2; // +1 for 0-index, +1 for header row
    if (!row.matricNumber?.trim()) {
      errors.push({ row: rowNum, field: "matricNumber", message: "Matric number is required." });
    } else if (seenMatric.has(row.matricNumber)) {
      errors.push({ row: rowNum, field: "matricNumber", message: "Duplicate matric number within this file." });
    } else if (existingMatrics.has(row.matricNumber)) {
      errors.push({ row: rowNum, field: "matricNumber", message: "Matric number already exists in the system." });
    }
    seenMatric.add(row.matricNumber);

    if (!row.fullName?.trim()) errors.push({ row: rowNum, field: "fullName", message: "Full name is required." });

    const deptKey = `${row.facultyCode}:${row.departmentCode}`;
    if (!deptByCode.has(deptKey)) {
      errors.push({
        row: rowNum,
        field: "departmentCode",
        message: `Unknown faculty/department combination: ${deptKey}`,
      });
    }
    if (!row.level?.trim()) errors.push({ row: rowNum, field: "level", message: "Level is required." });
  });

  return { totalRows: rows.length, errors, validRows: rows.length - new Set(errors.map((e) => e.row)).size };
}

export async function commitStudentImport(params: {
  rows: StudentImportRow[];
  fileName: string;
  uploadedByUserId: string;
  ctx: { ipAddress?: string; userAgent?: string };
}) {
  const validation = await validateStudentImport(params.rows);
  if (validation.errors.length > 0) {
    throw AppError.badRequest("Import has validation errors. Fix them before committing.", "IMPORT_HAS_ERRORS", {
      errors: validation.errors,
    });
  }

  const departments = await prisma.department.findMany({ include: { faculty: true } });
  type DepartmentWithFaculty = Prisma.DepartmentGetPayload<{ include: { faculty: true } }>;
  const deptByCode = new Map<string, DepartmentWithFaculty>(
    departments.map((d): [string, DepartmentWithFaculty] => [`${d.faculty.code}:${d.code}`, d])
  );

  const batch = await prisma.$transaction(async (tx) => {
    const createdBatch = await tx.studentImportBatch.create({
      data: {
        fileName: params.fileName,
        uploadedBy: params.uploadedByUserId,
        totalRows: params.rows.length,
        validRows: params.rows.length,
        errorRows: 0,
        status: "IMPORTED",
      },
    });

    const passwordHash = await hashPassword(env.DEFAULT_STUDENT_PASSWORD);
    for (const row of params.rows) {
      const dept = deptByCode.get(`${row.facultyCode}:${row.departmentCode}`)!;
      const student = await tx.student.create({
        data: {
          matricNumber: row.matricNumber,
          fullName: row.fullName,
          departmentId: dept.id,
          facultyId: dept.facultyId,
          level: row.level,
          importedBatchId: createdBatch.id,
        },
      });
      // Imported students can sign in immediately with their matric number
      // and the configured default password.
      await createStudentUser(tx, student, passwordHash);
    }

    await logAudit(
      {
        actorUserId: params.uploadedByUserId,
        action: "STUDENT_BULK_IMPORT",
        entityType: "StudentImportBatch",
        entityId: createdBatch.id,
        newValue: { totalRows: params.rows.length, fileName: params.fileName, studentAccountsCreated: params.rows.length },
        ipAddress: params.ctx.ipAddress,
        userAgent: params.ctx.userAgent,
      },
      tx
    );

    return createdBatch;
  });

  return batch;
}
