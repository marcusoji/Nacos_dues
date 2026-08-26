import { PaymentChannel } from "@prisma/client";

/**
 * Paystack's official `channels` values (Transaction API, current as of
 * integration): card, bank, apple_pay, ussd, qr, mobile_money, bank_transfer,
 * eft, capitec_pay, payattitude. "capitec_pay" and "payattitude" are South
 * Africa-specific and irrelevant to a Nigerian student body, so they are
 * left out of CHANNELS_OFFERED_BY_DEFAULT but still map cleanly to OTHER
 * below if a chapter ever operates elsewhere.
 *
 * There is no "opay" channel in Paystack's API. A student paying with OPay
 * completes it through BANK_TRANSFER (sending from the OPay app to the
 * temporary account Paystack generates) or CARD (an OPay-issued card). The
 * UI reflects this honestly instead of presenting a fake distinct option —
 * see docs/02-architecture.md.
 */
export const PAYSTACK_CHANNEL_MAP: Record<string, PaymentChannel> = {
  card: "CARD",
  bank: "BANK",
  bank_transfer: "BANK_TRANSFER",
  ussd: "USSD",
  qr: "QR",
  mobile_money: "MOBILE_MONEY",
  apple_pay: "APPLE_PAY",
  eft: "EFT",
  capitec_pay: "OTHER",
  payattitude: "OTHER",
};

export function mapPaystackChannel(channel: string | null | undefined): PaymentChannel | null {
  if (!channel) return null;
  return PAYSTACK_CHANNEL_MAP[channel] ?? "OTHER";
}

// Default set of `channels` sent to Paystack's initialize endpoint when no
// PaymentMethodConfig rows exist yet (fresh install, before seeding). Once
// seeded, payment.service.ts reads enabled channels from the database
// instead — see payment_method_configs table.
export const DEFAULT_ENABLED_CHANNELS = ["card", "bank_transfer", "ussd", "bank"];
