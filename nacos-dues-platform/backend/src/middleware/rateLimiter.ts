import rateLimit from "express-rate-limit";
import { env } from "../config/env";

// NOTE: express-rate-limit's default MemoryStore is fine for a single
// instance / low-traffic departmental deployment. The moment this runs on
// more than one server process (horizontal scaling), swap the `store`
// option for a Redis-backed store (rate-limit-redis) — flagged again in
// docs/06-implementation-plan.md under "near-term hardening".

export const generalApiLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 120,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: { code: "RATE_LIMITED", message: "Too many requests. Please slow down." } },
});

export const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: env.LOGIN_RATE_LIMIT_MAX,
  standardHeaders: true,
  legacyHeaders: false,
  skipSuccessfulRequests: true,
  message: { error: { code: "RATE_LIMITED", message: "Too many attempts. Please try again later." } },
});

export const paymentInitLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 6,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    error: { code: "RATE_LIMITED", message: "Too many payment attempts. Please wait a moment and try again." },
  },
});

// Deliberately tight: receipt verification is public, so it is the most
// tempting target for enumeration (Section 45 — "receipt enumeration").
export const receiptVerifyLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 15,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: { code: "RATE_LIMITED", message: "Too many verification attempts. Please wait a moment." } },
});

export const webhookLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 100, // Paystack retries aggressively; this must stay generous
  standardHeaders: false,
  legacyHeaders: false,
});
