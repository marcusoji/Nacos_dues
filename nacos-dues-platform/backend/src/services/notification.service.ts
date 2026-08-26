import { Resend } from "resend";
import { Prisma } from "@prisma/client";
import { prisma } from "../config/prisma";
import { env } from "../config/env";
import { logger } from "../config/logger";

const resend = env.RESEND_API_KEY ? new Resend(env.RESEND_API_KEY) : null;

/**
 * Every outbound email is written to the notifications table FIRST (status
 * PENDING), then sent, then updated to SENT/FAILED. This means a crash
 * mid-send leaves an auditable PENDING row a retry job can pick up, instead
 * of a notification that silently never happened — Section 34
 * "retry-safe".
 */
async function sendAndRecord(input: {
  userId?: string;
  type: string;
  recipient: string;
  subject: string;
  html: string;
  payload?: Record<string, unknown>;
}) {
  const notification = await prisma.notification.create({
    data: {
      userId: input.userId,
      type: input.type,
      channel: "EMAIL",
      recipient: input.recipient,
      subject: input.subject,
      status: "PENDING",
      payload: input.payload as unknown as Prisma.InputJsonValue,
    },
  });

  if (!resend) {
    // No provider configured (e.g. local dev without a Resend key). Log
    // loudly instead of pretending to send — never fake a successful send.
    logger.warn({ to: input.recipient, subject: input.subject }, "RESEND_API_KEY not set — email NOT sent (logged only)");
    await prisma.notification.update({ where: { id: notification.id }, data: { status: "FAILED", error: "No email provider configured" } });
    return;
  }

  try {
    await resend.emails.send({
      from: env.NOTIFICATIONS_FROM_EMAIL,
      to: input.recipient,
      subject: input.subject,
      html: input.html,
    });
    await prisma.notification.update({ where: { id: notification.id }, data: { status: "SENT", sentAt: new Date() } });
  } catch (err) {
    logger.error({ err, notificationId: notification.id }, "Failed to send email");
    await prisma.notification.update({
      where: { id: notification.id },
      data: { status: "FAILED", error: err instanceof Error ? err.message : String(err), retryCount: { increment: 1 } },
    });
  }
}

export async function queuePaymentSuccessEmail(transactionId: string): Promise<void> {
  const transaction = await prisma.transaction.findUnique({
    where: { id: transactionId },
    include: { student: { include: { user: true } }, dues: { include: { session: true } }, receipt: true },
  });
  if (!transaction?.student.user || !transaction.receipt) return;

  const nairaAmount = (Number(transaction.amountKobo) / 100).toLocaleString("en-NG");

  await sendAndRecord({
    userId: transaction.student.userId ?? undefined,
    type: "PAYMENT_SUCCESS",
    recipient: transaction.student.user.email,
    subject: `${env.ORG_NAME} — Payment Received (₦${nairaAmount})`,
    html: `
      <div style="font-family: Inter, Arial, sans-serif; max-width: 480px; margin: 0 auto; padding: 24px;">
        <h2 style="color:#131B3A;">Your ${env.ORG_NAME} dues payment was successful.</h2>
        <p>Hi ${transaction.student.fullName.split(" ")[0]},</p>
        <p>We've confirmed your payment for <strong>${transaction.dues.title}</strong> (${transaction.dues.session.name}).</p>
        <table style="width:100%; border-collapse: collapse; margin: 16px 0;">
          <tr><td style="padding:6px 0; color:#555;">Receipt Number</td><td style="text-align:right; font-family: monospace;">${transaction.receipt.receiptNumber}</td></tr>
          <tr><td style="padding:6px 0; color:#555;">Amount</td><td style="text-align:right;">₦${nairaAmount}</td></tr>
          <tr><td style="padding:6px 0; color:#555;">Reference</td><td style="text-align:right; font-family: monospace;">${transaction.reference}</td></tr>
        </table>
        <p>You can view or download your receipt anytime from your dashboard, or verify it publicly at:</p>
        <p><a href="${env.APP_URL}/verify/receipt/${transaction.receipt.receiptNumber}">${env.APP_URL}/verify/receipt/${transaction.receipt.receiptNumber}</a></p>
        <p style="color:#888; font-size: 13px; margin-top: 32px;">Payment verified electronically. This is an automated message from ${env.ORG_NAME} Dues.</p>
      </div>
    `,
    payload: { transactionId, receiptNumber: transaction.receipt.receiptNumber },
  });
}

export async function queuePaymentPendingEmail(transactionId: string): Promise<void> {
  const transaction = await prisma.transaction.findUnique({
    where: { id: transactionId },
    include: { student: { include: { user: true } }, dues: true },
  });
  if (!transaction?.student.user) return;

  await sendAndRecord({
    userId: transaction.student.userId ?? undefined,
    type: "PAYMENT_PENDING",
    recipient: transaction.student.user.email,
    subject: `${env.ORG_NAME} — We're confirming your payment`,
    html: `<p>We've received your bank transfer for <strong>${transaction.dues.title}</strong> and are waiting for your bank to confirm it. This can take a few minutes. We'll email you the moment it's confirmed — please don't pay again.</p>`,
  });
}

export async function queueAdminAlert(subject: string, html: string, recipients: string[]): Promise<void> {
  for (const recipient of recipients) {
    await sendAndRecord({ type: "ADMIN_ALERT", recipient, subject, html });
  }
}
