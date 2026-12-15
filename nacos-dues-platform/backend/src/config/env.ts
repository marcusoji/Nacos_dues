import "dotenv/config";
import { z } from "zod";

// Fail fast: a payment system should never boot with a missing secret and
// silently fall back to an insecure default. Every required var is validated
// here, once, at process start.
const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().default(4000),
  APP_URL: z.string().url(),
  API_URL: z.string().url(),

  DATABASE_URL: z.string().min(1),

  ACCESS_TOKEN_SECRET: z.string().min(32, "ACCESS_TOKEN_SECRET must be at least 32 chars"),
  REFRESH_TOKEN_SECRET: z.string().min(32, "REFRESH_TOKEN_SECRET must be at least 32 chars"),
  ACCESS_TOKEN_TTL: z.string().default("15m"),
  REFRESH_TOKEN_TTL: z.string().default("30d"),
  COOKIE_DOMAIN: z.string().default("localhost"),
  MFA_ENCRYPTION_KEY: z.string().min(32),

  PAYSTACK_SECRET_KEY: z.string().min(1, "PAYSTACK_SECRET_KEY is required"),
  PAYSTACK_PUBLIC_KEY: z.string().min(1, "PAYSTACK_PUBLIC_KEY is required"),
  PAYSTACK_BASE_URL: z.string().url().default("https://api.paystack.co"),

  RESEND_API_KEY: z.string().optional(),
  NOTIFICATIONS_FROM_EMAIL: z.string().default("NACOS Dues <no-reply@example.org>"),

  ORG_NAME: z.string().default("NACOS"),
  RECEIPT_PREFIX: z.string().default("NACOS"),
  DEFAULT_CURRENCY: z.string().default("NGN"),
  // Fallback WhatsApp number for offline-payment evidence when a dues record
  // does not name its own contact.
  OFFLINE_PAYMENT_WHATSAPP: z.string().optional(),
  // Used when an imported student account is provisioned. Replace with
  // per-student generated passwords once delivery is available.
  DEFAULT_STUDENT_PASSWORD: z.string().min(8).default("Nacos@2026"),

  LOGIN_RATE_LIMIT_MAX: z.coerce.number().default(10),
  LOGIN_LOCKOUT_THRESHOLD: z.coerce.number().default(5),
  LOGIN_LOCKOUT_MINUTES: z.coerce.number().default(15),

  CORS_ALLOWED_ORIGINS: z.string().default("http://localhost:5173"),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  // Intentionally verbose here only — this is the one place a startup
  // failure is allowed to print details, because it never reaches an
  // end user and must be actionable for whoever is deploying.
  console.error("❌ Invalid environment configuration:");
  console.error(parsed.error.flatten().fieldErrors);
  process.exit(1);
}

export const env = {
  ...parsed.data,
  isProduction: parsed.data.NODE_ENV === "production",
  isTest: parsed.data.NODE_ENV === "test",
  corsAllowedOrigins: parsed.data.CORS_ALLOWED_ORIGINS.split(",").map((s) => s.trim()),
};
