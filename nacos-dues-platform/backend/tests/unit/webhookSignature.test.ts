import { describe, it, expect, beforeAll, vi } from "vitest";
import crypto from "node:crypto";

// verifyWebhookSignature reads env.PAYSTACK_SECRET_KEY at import time via
// config/env.ts, so the required env vars must exist before either module
// loads. vitest.config.ts points `env` at tests/.env.test for exactly this
// reason — see that file for the full fixture list.
let verifyWebhookSignature: typeof import("../../src/services/payment.service").verifyWebhookSignature;

beforeAll(async () => {
  ({ verifyWebhookSignature } = await import("../../src/services/payment.service"));
});

const SECRET = "sk_test_fixture_secret_for_unit_tests_only";

function sign(body: string, secret = SECRET): string {
  return crypto.createHmac("sha512", secret).update(body).digest("hex");
}

describe("verifyWebhookSignature", () => {
  it("accepts a correctly signed payload", () => {
    const body = JSON.stringify({ event: "charge.success", data: { id: 123, reference: "ref_1" } });
    const signature = sign(body);
    expect(verifyWebhookSignature(Buffer.from(body), signature)).toBe(true);
  });

  it("rejects a payload signed with the wrong secret", () => {
    const body = JSON.stringify({ event: "charge.success", data: { id: 123, reference: "ref_1" } });
    const signature = sign(body, "wrong_secret");
    expect(verifyWebhookSignature(Buffer.from(body), signature)).toBe(false);
  });

  it("rejects a tampered body even with a signature that was valid for the original body", () => {
    const originalBody = JSON.stringify({ event: "charge.success", data: { id: 123, amount: 500000 } });
    const signature = sign(originalBody);
    const tamperedBody = JSON.stringify({ event: "charge.success", data: { id: 123, amount: 5 } });
    expect(verifyWebhookSignature(Buffer.from(tamperedBody), signature)).toBe(false);
  });

  it("rejects a missing signature header", () => {
    const body = JSON.stringify({ event: "charge.success", data: { id: 123 } });
    expect(verifyWebhookSignature(Buffer.from(body), undefined)).toBe(false);
  });

  it("rejects an empty-string signature", () => {
    const body = JSON.stringify({ event: "charge.success", data: { id: 123 } });
    expect(verifyWebhookSignature(Buffer.from(body), "")).toBe(false);
  });

  it("is not vulnerable to a naive length-mismatch throw from timingSafeEqual", () => {
    const body = JSON.stringify({ event: "charge.success", data: { id: 123 } });
    // A much shorter garbage signature must return false, not throw.
    expect(() => verifyWebhookSignature(Buffer.from(body), "abc")).not.toThrow();
    expect(verifyWebhookSignature(Buffer.from(body), "abc")).toBe(false);
  });
});
