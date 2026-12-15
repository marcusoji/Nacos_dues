import { Router } from "express";
import * as offlineController from "../controllers/offlinePayment.controller";
import { authenticate, requirePermission, requireStudent } from "../middleware/auth";
import { requireStepUp } from "../middleware/stepUpAuth";
import { validate } from "../middleware/validate";
import { PERMISSIONS } from "../constants/permissions";
import {
  submitOfflineClaimSchema,
  listOfflineClaimsQuerySchema,
  reviewOfflineClaimSchema,
} from "../validators/offline.validators";

const router = Router();

// Student
router.get("/options", authenticate, requireStudent, offlineController.listOptions);
router.post("/", authenticate, requireStudent, validate({ body: submitOfflineClaimSchema }), offlineController.submitClaim);
router.get("/me", authenticate, requireStudent, offlineController.listOwnClaims);

// Admin
router.get(
  "/admin",
  authenticate,
  requirePermission(PERMISSIONS.OFFLINE_PAYMENTS_VIEW),
  validate({ query: listOfflineClaimsQuerySchema }),
  offlineController.listClaims
);
router.post(
  "/admin/:id/review",
  authenticate,
  requirePermission(PERMISSIONS.OFFLINE_PAYMENTS_REVIEW),
  requireStepUp("OFFLINE_CLAIM_REVIEW"),
  validate({ body: reviewOfflineClaimSchema }),
  offlineController.reviewClaim
);

export default router;
