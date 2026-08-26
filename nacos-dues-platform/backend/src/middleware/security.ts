import cors from "cors";
import helmet from "helmet";
import { env } from "../config/env";

// Strict allowlist CORS — credentials (cookies) only ever sent to origins we
// explicitly trust, never a wildcard.
export const corsMiddleware = cors({
  origin: (origin, callback) => {
    if (!origin || env.corsAllowedOrigins.includes(origin)) {
      callback(null, true);
    } else {
      callback(new Error("Not allowed by CORS"));
    }
  },
  credentials: true,
  methods: ["GET", "POST", "PUT", "PATCH", "DELETE"],
  allowedHeaders: ["Content-Type", "Authorization", "X-CSRF-Token"],
});

// helmet() ships sane defaults (X-Content-Type-Options, X-Frame-Options,
// HSTS in production, etc). CSP is set explicitly and kept tight: no inline
// scripts, no third-party script origins beyond Paystack's own checkout
// (which redirects rather than iframing, so it doesn't even need a
// frame-src entry here).
export const helmetMiddleware = helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'"],
      styleSrc: ["'self'", "'unsafe-inline'"],
      imgSrc: ["'self'", "data:", "https:"],
      connectSrc: ["'self'", "https://api.paystack.co"],
      frameAncestors: ["'none'"],
      objectSrc: ["'none'"],
      baseUri: ["'self'"],
      formAction: ["'self'", "https://checkout.paystack.com"],
    },
  },
  crossOriginResourcePolicy: { policy: "same-site" },
});
