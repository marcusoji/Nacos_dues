import { Router } from "express";
import * as reportController from "../controllers/report.controller";
import { authenticate, requirePermission } from "../middleware/auth";
import { validate } from "../middleware/validate";
import { PERMISSIONS } from "../constants/permissions";
import { collectionReportQuerySchema, paidUnpaidReportQuerySchema, exportQuerySchema } from "../validators/report.validators";

const router = Router();

router.get(
  "/collection",
  authenticate,
  requirePermission(PERMISSIONS.REPORTS_VIEW),
  validate({ query: collectionReportQuerySchema }),
  reportController.collectionReport
);
router.get(
  "/paid-unpaid",
  authenticate,
  requirePermission(PERMISSIONS.REPORTS_VIEW),
  validate({ query: paidUnpaidReportQuerySchema }),
  reportController.paidUnpaidReport
);
router.get(
  "/export/csv",
  authenticate,
  requirePermission(PERMISSIONS.REPORTS_EXPORT),
  validate({ query: exportQuerySchema }),
  reportController.exportCsv
);
router.get(
  "/export/xlsx",
  authenticate,
  requirePermission(PERMISSIONS.REPORTS_EXPORT),
  validate({ query: exportQuerySchema }),
  reportController.exportExcel
);

export default router;
