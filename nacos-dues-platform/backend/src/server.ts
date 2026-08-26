import { createApp } from "./app";
import { env } from "./config/env";
import { logger } from "./config/logger";
import { prisma } from "./config/prisma";
import { startAbandonedTransactionSweep } from "./jobs/sweepAbandonedTransactions";

async function main() {
  // Fail fast if the database is unreachable rather than accepting traffic
  // and failing every request one at a time.
  await prisma.$connect();
  logger.info("Database connection established");

  const app = createApp();

  const server = app.listen(env.PORT, () => {
    logger.info(`NACOS Dues API listening on port ${env.PORT} [${env.NODE_ENV}]`);
  });

  const stopSweep = startAbandonedTransactionSweep();

  const shutdown = async (signal: string) => {
    logger.info(`Received ${signal}, shutting down gracefully...`);
    stopSweep();
    server.close(async () => {
      await prisma.$disconnect();
      logger.info("Shutdown complete.");
      process.exit(0);
    });
    // Force-exit if graceful shutdown hangs for any reason.
    setTimeout(() => process.exit(1), 10_000).unref();
  };

  process.on("SIGTERM", () => shutdown("SIGTERM"));
  process.on("SIGINT", () => shutdown("SIGINT"));
  process.on("unhandledRejection", (reason) => {
    logger.error({ reason }, "Unhandled promise rejection");
  });
}

main().catch((err) => {
  // eslint-disable-next-line no-console
  console.error("Fatal error during startup:", err);
  process.exit(1);
});
