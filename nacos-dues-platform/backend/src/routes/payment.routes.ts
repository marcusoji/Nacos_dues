import { Router } from "express";
import * as paymentController from "../controllers/payment.controller";
import { authenticate, requirePermission, requireStudent } from "../middleware/auth";
import { requireStepUp } from "../middleware/stepUpAuth";
import { paymentInitLimiter } from "../middleware/rateLimiter";
import { validate } from "../middleware/validate";
import { PERMISSIONS } from "../constants/permissions";
import {
  initializePaymentSchema,
  verifyPaymentParamsSchema,
  listTransactionsQuerySchema,
  manualCorrectionSchema,
} from "../validators/payment.validators";

const router = Router();

// Student-facing
router.post(
  "/initialize",
  authenticate,
  requireStudent,
  paymentInitLimiter,
  validate({ body: initializePaymentSchema }),
  paymentController.initializePayment
);
router.get(
  "/verify/:reference",
  authenticate,
  requireStudent,
  validate({ params: verifyPaymentParamsSchema }),
  paymentController.verifyPayment
);

// Admin
router.get(
  "/admin/transactions",
  authenticate,
  requirePermission(PERMISSIONS.TRANSACTIONS_VIEW),
  validate({ query: listTransactionsQuerySchema }),
  paymentController.listTransactions
);
router.get("/admin/transactions/:id", authenticate, requirePermission(PERMISSIONS.TRANSACTIONS_VIEW), paymentController.getTransaction);
router.post(
  "/admin/transactions/:id/correct",
  authenticate,
  requirePermission(PERMISSIONS.TRANSACTIONS_CORRECT),
  requireStepUp("TRANSACTION_MANUAL_CORRECTION"),
  validate({ body: manualCorrectionSchema }),
  paymentController.manualCorrection
);

export default router;
