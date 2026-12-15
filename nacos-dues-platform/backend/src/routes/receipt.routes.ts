import { Router } from "express";
import * as receiptController from "../controllers/receipt.controller";
import { authenticate, requirePermission, requireStudent } from "../middleware/auth";
import { requireStepUp } from "../middleware/stepUpAuth";
import { validate } from "../middleware/validate";
import { PERMISSIONS } from "../constants/permissions";
import {
  issueReceiptSchema,
  listPendingReceiptsQuerySchema,
  listIssuedReceiptsQuerySchema,
} from "../validators/receipt.validators";

const router = Router();

// Admin — must be declared BEFORE "/:id" so "admin" is never swallowed as an id.
router.get(
  "/admin/pending",
  authenticate,
  requirePermission(PERMISSIONS.RECEIPTS_ISSUE),
  validate({ query: listPendingReceiptsQuerySchema }),
  receiptController.listPendingReceipts
);
router.get(
  "/admin/issued",
  authenticate,
  requirePermission(PERMISSIONS.RECEIPTS_VIEW),
  validate({ query: listIssuedReceiptsQuerySchema }),
  receiptController.listIssuedReceipts
);
router.post(
  "/admin/issue",
  authenticate,
  requirePermission(PERMISSIONS.RECEIPTS_ISSUE),
  requireStepUp("RECEIPT_ISSUE"),
  validate({ body: issueReceiptSchema }),
  receiptController.issueReceipt
);

// Student
router.get("/", authenticate, requireStudent, receiptController.listOwnReceipts);
router.get("/:id", authenticate, requireStudent, receiptController.getOwnReceipt);

export default router;
