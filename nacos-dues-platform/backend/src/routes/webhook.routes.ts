import { Router } from "express";
import * as webhookController from "../controllers/webhook.controller";
import { webhookLimiter } from "../middleware/rateLimiter";

const router = Router();

// NOTE: raw-body capture for signature verification is wired in app.ts,
// BEFORE the global express.json() parser reaches this path — see the
// comment there for why that ordering matters.
router.post("/paystack", webhookLimiter, webhookController.handlePaystackWebhook);

export default router;
