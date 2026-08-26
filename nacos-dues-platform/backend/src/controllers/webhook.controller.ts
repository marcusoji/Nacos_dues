import { Request, Response } from "express";
import { asyncHandler } from "../utils/asyncHandler";
import * as paymentService from "../services/payment.service";
import { logger } from "../config/logger";

/**
 * Always responds 200 quickly, even on internal issues after the signature
 * check passes — Paystack interprets non-2xx as "retry me", and we would
 * rather investigate a logged failure ourselves than get the exact same
 * webhook replayed every few minutes for 72 hours. The one deliberate
 * exception is an invalid signature, which returns 401 so a genuinely
 * misconfigured endpoint is loudly visible in the Paystack dashboard's
 * webhook delivery log instead of silently reporting success.
 */
export const handlePaystackWebhook = asyncHandler(async (req: Request, res: Response) => {
  const signature = req.get("x-paystack-signature");

  try {
    const result = await paymentService.handlePaystackWebhook(req.rawBody ?? Buffer.from(""), signature);
    res.status(200).json({ received: true, ...result });
  } catch (err) {
    if (err instanceof Error && "statusCode" in err && (err as { statusCode: number }).statusCode === 401) {
      res.status(401).json({ received: false, error: "invalid_signature" });
      return;
    }
    logger.error({ err }, "Unhandled error while processing Paystack webhook");
    // Acknowledge receipt anyway so Paystack doesn't hammer retries for an
    // error on OUR side; the failure is fully logged for investigation and
    // the transaction remains recoverable via the student's next poll or
    // the admin reconciliation job.
    res.status(200).json({ received: true, processed: false });
  }
});
