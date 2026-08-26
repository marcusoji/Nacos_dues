// Minimal typed surface of the Paystack Transaction API that this codebase
// actually uses. Deliberately not exhaustive — extend as new fields are
// needed rather than mirroring Paystack's entire schema up front.

export interface PaystackInitializeRequest {
  email: string;
  amount: number; // kobo, integer
  reference: string;
  currency?: string;
  callback_url?: string;
  channels?: string[];
  metadata?: Record<string, unknown>;
}

export interface PaystackInitializeResponseData {
  authorization_url: string;
  access_code: string;
  reference: string;
}

export interface PaystackVerifyResponseData {
  id: number;
  domain: string;
  status: "success" | "failed" | "abandoned" | string;
  reference: string;
  amount: number; // kobo
  currency: string;
  channel: string; // "card" | "bank_transfer" | "ussd" | "bank" | "qr" | "mobile_money" | "apple_pay" | "eft"
  gateway_response: string;
  paid_at: string | null;
  created_at: string;
  customer: {
    id: number;
    email: string;
    customer_code: string;
  };
  metadata: Record<string, unknown> | null;
  fees: number | null;
}

export interface PaystackApiResponse<T> {
  status: boolean;
  message: string;
  data: T;
}

export interface PaystackWebhookPayload {
  event: string; // e.g. "charge.success"
  data: PaystackVerifyResponseData;
}
