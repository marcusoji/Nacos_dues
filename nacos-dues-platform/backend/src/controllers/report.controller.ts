import { Request, Response } from "express";
import { z } from "zod";
import { asyncHandler } from "../utils/asyncHandler";
import * as reportService from "../services/report.service";
import { logAudit } from "../services/audit.service";
import { collectionReportQuerySchema, paidUnpaidReportQuerySchema, exportQuerySchema } from "../validators/report.validators";
import { actorScopeFromUser } from "../utils/scope";

// req.query has already been validated AND replaced with the parsed,
// type-coerced result by middleware/validate.ts (see report.routes.ts) — so
// these are real types (a real Date for `from`/`to`, a real literal union
// for `groupBy`), not unchecked `as` assertions over raw query strings.
type CollectionReportQuery = z.infer<typeof collectionReportQuerySchema>;
type PaidUnpaidReportQuery = z.infer<typeof paidUnpaidReportQuerySchema>;
type ExportQuery = z.infer<typeof exportQuerySchema>;

export const collectionReport = asyncHandler(async (req: Request, res: Response) => {
  const query = req.query as unknown as CollectionReportQuery;
  const data = await reportService.getCollectionReport(actorScopeFromUser(req.user), query.sessionId, query.groupBy);
  res.status(200).json({ data });
});

export const paidUnpaidReport = asyncHandler(async (req: Request, res: Response) => {
  const query = req.query as unknown as PaidUnpaidReportQuery;
  const data = await reportService.getPaidUnpaidReport(actorScopeFromUser(req.user), query.sessionId);
  res.status(200).json({ data });
});

export const exportCsv = asyncHandler(async (req: Request, res: Response) => {
  const query = req.query as unknown as ExportQuery;
  const transactions = await reportService.getTransactionsForExport(actorScopeFromUser(req.user), query);
  const csv = reportService.transactionsToCsv(transactions);

  await logAudit({ actorUserId: req.user!.sub, action: "REPORT_EXPORTED", newValue: { format: "csv", rowCount: transactions.length } });

  res.setHeader("Content-Type", "text/csv");
  res.setHeader("Content-Disposition", `attachment; filename="nacos-transactions-${Date.now()}.csv"`);
  res.status(200).send(csv);
});

export const exportExcel = asyncHandler(async (req: Request, res: Response) => {
  const query = req.query as unknown as ExportQuery;
  const transactions = await reportService.getTransactionsForExport(actorScopeFromUser(req.user), query);
  const buffer = await reportService.transactionsToExcelBuffer(transactions);

  await logAudit({ actorUserId: req.user!.sub, action: "REPORT_EXPORTED", newValue: { format: "xlsx", rowCount: transactions.length } });

  res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
  res.setHeader("Content-Disposition", `attachment; filename="nacos-transactions-${Date.now()}.xlsx"`);
  res.status(200).send(buffer);
});
