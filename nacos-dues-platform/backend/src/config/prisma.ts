import { PrismaClient } from "@prisma/client";
import { env } from "./env";

// Single shared Prisma instance. In dev with hot-reload (tsx watch) we cache
// it on `global` so repeated reloads don't exhaust the Postgres connection
// pool — a very common footgun in Node+Prisma dev setups.
declare global {
  // eslint-disable-next-line no-var
  var __prisma: PrismaClient | undefined;
}

export const prisma =
  global.__prisma ??
  new PrismaClient({
    log: env.isProduction ? ["error", "warn"] : ["error", "warn", "query"],
  });

if (!env.isProduction) {
  global.__prisma = prisma;
}
