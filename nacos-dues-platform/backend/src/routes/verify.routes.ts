import { Router } from "express";
import * as verifyController from "../controllers/verify.controller";
import { receiptVerifyLimiter } from "../middleware/rateLimiter";
import { validate } from "../middleware/validate";
import { receiptVerifyParamsSchema } from "../validators/payment.validators";

const router = Router();

// Fully public, no auth — this is the point of the endpoint (Section 23).
router.get("/receipt/:receiptNumber", receiptVerifyLimiter, validate({ params: receiptVerifyParamsSchema }), verifyController.verifyReceipt);

export default router;
