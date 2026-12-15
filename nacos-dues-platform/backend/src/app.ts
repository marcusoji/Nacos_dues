import express, { NextFunction, Request, Response } from "express";
import cookieParser from "cookie-parser";
import compression from "compression";
import crypto from "node:crypto";
import pinoHttp from "pino-http";
import { logger } from "./config/logger";
import { corsMiddleware, helmetMiddleware } from "./middleware/security";
import { generalApiLimiter } from "./middleware/rateLimiter";
import { errorHandler, notFoundHandler } from "./middleware/errorHandler";
import routes from "./routes";

export function createApp() {
  const app = express();

  app.set("trust proxy", 1); // required for req.ip / rate-limiting to work correctly behind a reverse proxy (nginx, Render, Railway, etc.)

  // BigInt fields (money, in kobo) flow straight out of Prisma into JSON
  // responses. JSON.stringify can't serialize BigInt natively — this single
  // app-level setting fixes that everywhere instead of every controller
  // remembering to call .toString() on every money field.
  app.set("json replacer", (_key: string, value: unknown) => (typeof value === "bigint" ? value.toString() : value));

  app.use(helmetMiddleware);
  app.use(corsMiddleware);
  app.use(compression());

  app.use((req: Request, _res: Response, next: NextFunction) => {
    req.requestId = crypto.randomUUID();
    next();
  });
  app.use(pinoHttp({ logger, genReqId: (req) => (req as Request).requestId ?? crypto.randomUUID() }));

  // ---------------------------------------------------------------------
  // CRITICAL: the Paystack webhook route needs the exact raw request bytes
  // to verify the HMAC-SHA512 signature (see payment.service.ts
  // verifyWebhookSignature). Re-serializing req.body with JSON.stringify()
  // to compute the HMAC is NOT safe — differences in key order/whitespace
  // between Paystack's original bytes and our re-serialized copy can
  // silently break verification. We use express.json()'s `verify` hook to
  // stash the untouched raw buffer on req.rawBody as a side effect of the
  // single JSON parse pass below.
  //
  // (An earlier version of this file used a *second*, separate
  // express.raw() middleware scoped to this path before the global JSON
  // parser. That is a real footgun: once express.raw() consumes the
  // request stream into req.body, the global express.json() that runs
  // next has nothing left to read and hangs / errors. One parser, one
  // read, raw bytes captured via `verify` — that's the only correct way
  // to get both a parsed body and the original bytes from a single request.)
  // ---------------------------------------------------------------------
  app.use(
    express.json({
      limit: "1mb",
      verify: (req, _res, buf) => {
        (req as Request).rawBody = Buffer.from(buf);
      },
    })
  );
  app.use(cookieParser());
  app.use(generalApiLimiter);

  app.use("/api", routes);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
