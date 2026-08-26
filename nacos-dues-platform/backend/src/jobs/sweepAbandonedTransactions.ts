import { logger } from "../config/logger";
import { sweepExpiredTransactions } from "../services/payment.service";

const SWEEP_INTERVAL_MS = 5 * 60 * 1000; // every 5 minutes

/**
 * In-process interval timer — adequate for a single-instance departmental
 * deployment. The moment this runs on more than one server process, move
 * this to a proper scheduler (e.g. a Postgres-backed job table with a
 * `SELECT ... FOR UPDATE SKIP LOCKED` claim, or an external cron hitting a
 * protected /internal/sweep endpoint) so two instances don't race each
 * other — flagged in docs/06-implementation-plan.md.
 */
export function startAbandonedTransactionSweep(): () => void {
  const interval = setInterval(async () => {
    try {
      const count = await sweepExpiredTransactions();
      if (count > 0) logger.info({ count }, "Swept expired payment intents");
    } catch (err) {
      logger.error({ err }, "Abandoned transaction sweep failed");
    }
  }, SWEEP_INTERVAL_MS);

  return () => clearInterval(interval);
}
