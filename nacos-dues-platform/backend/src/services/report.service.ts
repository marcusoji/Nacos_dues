import ExcelJS from "exceljs";
import { Parser as CsvParser } from "json2csv";
import { prisma } from "../config/prisma";
import { Prisma, TransactionStatus } from "@prisma/client";
import { ActorScope, billableStudentScopeWhere, transactionScopeWhere } from "../utils/scope";

function koboToNaira(kobo: bigint): number {
  return Number(kobo) / 100;
}

export async function getCollectionReport(scope: ActorScope, sessionId: string, groupBy: "day" | "week" | "month") {
  const trunc = groupBy === "day" ? "day" : groupBy === "week" ? "week" : "month";
  const scopeClause =
    scope.scopeType === "DEPARTMENT" && scope.departmentId
      ? Prisma.sql`AND s.department_id = ${scope.departmentId}`
      : scope.scopeType === "FACULTY" && scope.facultyId
        ? Prisma.sql`AND s.faculty_id = ${scope.facultyId}`
        : Prisma.empty;

  const rows = await prisma.$queryRaw<{ period: Date; count: bigint; total: bigint }[]>`
    SELECT date_trunc(${trunc}, t."paid_at") as period, COUNT(*)::bigint as count, COALESCE(SUM(t."amount_kobo"),0)::bigint as total
    FROM transactions t JOIN students s ON s.id = t."student_id"
    WHERE t."session_id" = ${sessionId} AND t.status = 'SUCCESS' ${scopeClause}
    GROUP BY 1 ORDER BY 1 ASC
  `;
  return rows.map((r) => ({ period: r.period, count: Number(r.count), totalNaira: koboToNaira(r.total) }));
}

export async function getPaidUnpaidReport(scope: ActorScope, sessionId: string) {
  const dues = await prisma.dues.findMany({ where: { sessionId, isActive: true, deletedAt: null } });
  const duesIds = dues.map((d) => d.id);

  const paidStudentIds = new Set(
    (
      await prisma.transaction.findMany({
        where: { duesId: { in: duesIds }, status: "SUCCESS", ...transactionScopeWhere(scope) },
        select: { studentId: true },
      })
    ).map((t) => t.studentId)
  );

  const allStudents = await prisma.student.findMany({
    where: billableStudentScopeWhere(scope, sessionId),
    include: { department: true, faculty: true },
  });

  return allStudents.map((s) => ({
    matricNumber: s.matricNumber,
    fullName: s.fullName,
    department: s.department.name,
    faculty: s.faculty.name,
    level: s.level,
    status: paidStudentIds.has(s.id) ? "PAID" : "UNPAID",
  }));
}

export async function getTransactionsForExport(
  scope: ActorScope,
  params: { sessionId?: string; status?: TransactionStatus; from?: Date; to?: Date }
) {
  return prisma.transaction.findMany({
    where: {
      ...transactionScopeWhere(scope),
      ...(params.sessionId ? { sessionId: params.sessionId } : {}),
      ...(params.status ? { status: params.status } : {}),
      ...(params.from || params.to ? { createdAt: { gte: params.from, lte: params.to } } : {}),
    },
    include: { student: true, dues: true, receipt: true },
    orderBy: { createdAt: "desc" },
    take: 50_000, // hard ceiling — large exports should narrow the filter, never stream unbounded
  });
}

export function transactionsToCsv(
  transactions: Awaited<ReturnType<typeof getTransactionsForExport>>
): string {
  const rows = transactions.map((t) => ({
    reference: t.reference,
    matricNumber: t.student.matricNumber,
    studentName: t.student.fullName,
    dues: t.dues.title,
    amountNaira: koboToNaira(t.amountKobo),
    status: t.status,
    channel: t.channel ?? "",
    paidAt: t.paidAt?.toISOString() ?? "",
    receiptNumber: t.receipt?.receiptNumber ?? "",
    createdAt: t.createdAt.toISOString(),
  }));
  const parser = new CsvParser({
    fields: ["reference", "matricNumber", "studentName", "dues", "amountNaira", "status", "channel", "paidAt", "receiptNumber", "createdAt"],
  });
  return parser.parse(rows);
}

export async function transactionsToExcelBuffer(
  transactions: Awaited<ReturnType<typeof getTransactionsForExport>>
): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "NACOS Dues Platform";
  const sheet = workbook.addWorksheet("Transactions");

  sheet.columns = [
    { header: "Reference", key: "reference", width: 28 },
    { header: "Matric Number", key: "matricNumber", width: 16 },
    { header: "Student Name", key: "studentName", width: 28 },
    { header: "Dues", key: "dues", width: 24 },
    { header: "Amount (₦)", key: "amountNaira", width: 14 },
    { header: "Status", key: "status", width: 14 },
    { header: "Channel", key: "channel", width: 14 },
    { header: "Paid At", key: "paidAt", width: 22 },
    { header: "Receipt Number", key: "receiptNumber", width: 22 },
    { header: "Created At", key: "createdAt", width: 22 },
  ];
  sheet.getRow(1).font = { bold: true };

  transactions.forEach((t) => {
    sheet.addRow({
      reference: t.reference,
      matricNumber: t.student.matricNumber,
      studentName: t.student.fullName,
      dues: t.dues.title,
      amountNaira: koboToNaira(t.amountKobo),
      status: t.status,
      channel: t.channel ?? "",
      paidAt: t.paidAt?.toISOString() ?? "",
      receiptNumber: t.receipt?.receiptNumber ?? "",
      createdAt: t.createdAt.toISOString(),
    });
  });

  const arrayBuffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(arrayBuffer);
}
