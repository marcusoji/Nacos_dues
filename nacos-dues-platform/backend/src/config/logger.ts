import pino from "pino";
import { env } from "./env";

// Structured logging. Redact paths are the hard backstop against secrets
// leaking into logs even if a developer accidentally logs a whole object
// (e.g. `logger.info({ req })`) — see Section 28/44 of the brief.
export const logger = pino({
  level: env.isProduction ? "info" : "debug",
  transport: env.isProduction
    ? undefined
    : { target: "pino-pretty", options: { colorize: true, translateTime: "HH:MM:ss" } },
  redact: {
    paths: [
      "req.headers.authorization",
      "req.headers.cookie",
      "*.password",
      "*.passwordHash",
      "*.password_hash",
      "*.token",
      "*.accessToken",
      "*.refreshToken",
      "*.secret",
      "*.PAYSTACK_SECRET_KEY",
      "*.mfaSecretEncrypted",
      "*.cardNumber",
      "*.cvv",
      "*.pin",
      "*.otp",
    ],
    censor: "[REDACTED]",
  },
});
