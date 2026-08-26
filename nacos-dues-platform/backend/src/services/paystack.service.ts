import { env } from "../config/env";
import { logger } from "../config/logger";
import { AppError } from "../utils/AppError";
import {
  PaystackApiResponse,
  PaystackInitializeRequest,
  PaystackInitializeResponseData,
  PaystackVerifyResponseData,
} from "../types/paystack.types";

/**
 * The ONLY module in this codebase that talks to Paystack over HTTP. Every
 * other service depends on this one, never on `fetch` directly — that keeps
 * retry/timeout/error-shape handling in exactly one place.
 */
const BASE_URL = env.PAYSTACK_BASE_URL;

async function paystackFetch<T>(path: string, init: RequestInit): Promise<T> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15_000);

  let res: Response;
  try {
    res = await fetch(`${BASE_URL}${path}`, {
      ...init,
      signal: controller.signal,
      headers: {
        Authorization: `Bearer ${env.PAYSTACK_SECRET_KEY}`,
        "Content-Type": "application/json",
        ...init.headers,
      },
    });
  } catch (err) {
    logger.error({ err, path }, "Paystack request failed (network)");
    throw AppError.internal("We couldn't reach the payment provider. Please try again shortly.", "PAYSTACK_UNREACHABLE");
  } finally {
    clearTimeout(timeout);
  }

  const json = (await res.json().catch(() => null)) as PaystackApiResponse<T> | null;

  if (!res.ok || !json?.status) {
    logger.error({ status: res.status, body: json, path }, "Paystack API returned an error");
    throw AppError.badRequest(
      json?.message ?? "The payment provider rejected this request.",
      "PAYSTACK_API_ERROR"
    );
  }

  return json.data;
}

export async function initializeTransaction(
  payload: PaystackInitializeRequest
): Promise<PaystackInitializeResponseData> {
  return paystackFetch<PaystackInitializeResponseData>("/transaction/initialize", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function verifyTransaction(reference: string): Promise<PaystackVerifyResponseData> {
  return paystackFetch<PaystackVerifyResponseData>(
    `/transaction/verify/${encodeURIComponent(reference)}`,
    { method: "GET" }
  );
}
