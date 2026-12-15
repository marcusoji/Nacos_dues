import crypto from "node:crypto";
import { Prisma, Student, TransactionStatus, PaymentChannel } from "@prisma/client";
import { prisma } from "../config/prisma";
import { env } from "../config/env";
import { logger } from "../config/logger";
import { AppError } from "../utils/AppError";
import { generateTransactionReference } from "../utils/reference";
import { assertValidTransition, isTerminal, mapPaystackStatus } from "../constants/paymentStates";
import { DEFAULT_ENABLED_CHANNELS, mapPaystackChannel } from "../constants/paystackChannels";
import { resolveApplicableDues } from "./dues.service";
import * as paystackService from "./paystack.service";
import { issueReceiptForTransaction } from "./receipt.service";
import { applyGraduationIfEligible } from "./graduation.service";
import { logAudit, logSecurityEvent } from "./audit.service";
import { queuePaymentSuccessEmail } from "./notification.service";
import { evaluatePaymentEligibility } from "../utils/graduation";
import { ActorScope, isWithinScope, transactionScopeWhere } from "../utils/scope";
import { PaystackVerifyResponseData } from "../types/paystack.types";

const ACTIVE_STATUSES: TransactionStatus[] = ["INITIATED", "PENDING", "PROCESSING"];
const PENDING_INTENT_TTL_MS = 30 * 60 * 1000; // 30 minutes

async function getEnabledChannels(): Promise<string[]> {
  const configured = await prisma.paymentMethodConfig.findMany({ where: { isEnabled: true }, orderBy: { sortOrder: "asc" } });
  if (configured.length === 0) return DEFAULT_ENABLED_CHANNELS;
  return configured.map((c) => c.code);
}

/**
 * Creates the INITIATED row under Serializable isolation and retries once
 * on a serialization failure (Postgres error 40001) — this is the concrete
 * defense against the "two browser tabs" race in Section 31: whichever
 * transaction commits first wins; the loser retries, re-reads, and finds
 * the winner's row via findActiveTransaction instead of creating a
 * duplicate.
 */
async function createInitiatedTransactionSafely(
  student: Student,
  dues: { id: string; amountKobo: bigint; currency: string; sessionId: string },
  ctx: { ipAddress?: string; userAgent?: string }
) {
  const attempt = async () =>
    prisma.$transaction(
      async (tx) => {
        const existing = await tx.transaction.findFirst({
          where: { studentId: student.id, duesId: dues.id, status: { in: ACTIVE_STATUSES } },
        });
        if (existing) return { created: false as const, transaction: existing };

        const created = await tx.transaction.create({
          data: {
            reference: generateTransactionReference(),
            studentId: student.id,
            duesId: dues.id,
            sessionId: dues.sessionId,
            amountKobo: dues.amountKobo,
            currency: dues.currency,
            status: "INITIATED",
            ipAddress: ctx.ipAddress,
            userAgent: ctx.userAgent,
            expiresAt: new Date(Date.now() + PENDING_INTENT_TTL_MS),
          },
        });
        await tx.paymentEvent.create({
          data: { transactionId: created.id, eventType: "INITIALIZED", toStatus: "INITIATED" },
        });
        return { created: true as const, transaction: created };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable }
    );

  try {
    return await attempt();
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2034") {
      logger.warn({ studentId: student.id, duesId: dues.id }, "Serialization conflict on payment init, retrying once");
      return attempt();
    }
    throw err;
  }
}

async function findActiveTransaction(studentId: string, duesId: string) {
  const existing = await prisma.transaction.findFirst({
    where: { studentId, duesId, status: { in: ACTIVE_STATUSES } },
    orderBy: { createdAt: "desc" },
  });
  if (!existing) return null;

  // Sweep a stale intent right here rather than waiting for the background
  // job — the very next thing the caller does is decide whether to reuse
  // or recreate, so this must be current.
  if (existing.expiresAt && existing.expiresAt < new Date() && existing.status !== "PROCESSING") {
    const swept = await prisma.transaction.update({
      where: { id: existing.id },
      data: { status: "ABANDONED" },
    });
    await prisma.paymentEvent.create({
      data: { transactionId: existing.id, eventType: "STATUS_CHANGED", fromStatus: existing.status, toStatus: "ABANDONED", payload: { reason: "expired_intent" } },
    });
    void swept;
    return null;
  }
  return existing;
}

/**
 * Shared handling for "there is already an active transaction for this
 * student+dues that this request did not create." Used both when
 * findActiveTransaction finds one up front, AND when
 * createInitiatedTransactionSafely's internal race-recovery finds one — see
 * the comment at that second call site for why treating those two cases
 * identically (rather than letting the second one fall through to also
 * call Paystack) matters. Never returns a transaction still missing its
 * authorization_url; only ever returns a reusable, already-checkout-ready
 * PENDING transaction, or throws.
 */
function handleExistingActiveTransaction<T extends { status: TransactionStatus; authorizationUrl: string | null }>(
  existing: T
): T {
  if (existing.status === "PENDING" && existing.authorizationUrl) {
    return existing; // idempotent: same intent, same checkout link
  }
  if (existing.status === "PROCESSING") {
    throw AppError.conflict(
      "Your previous payment is still being confirmed. Please check its status instead of paying again.",
      "PAYMENT_PROCESSING"
    );
  }
  // INITIATED, or PENDING with no authorization_url yet — genuinely
  // mid-flight in another request (either another browser tab, or the
  // concurrent request that just won the Serializable race in
  // createInitiatedTransactionSafely and hasn't reached Paystack yet).
  // This request must not touch it — asking the client to retry shortly is
  // the only safe response.
  throw AppError.conflict("A payment is already being started. Please try again in a moment.", "PAYMENT_IN_FLIGHT");
}

// ---------------------------------------------------------------------------
// Initialize
// ---------------------------------------------------------------------------
export async function initializePayment(input: {
  studentId: string;
  email: string;
  ctx: { ipAddress?: string; userAgent?: string };
}) {
  const student = await prisma.student.findUnique({ where: { id: input.studentId } });
  if (!student) throw AppError.notFound("Student profile not found.");

  const eligibility = evaluatePaymentEligibility(student);
  if (!eligibility.allowed) {
    if (eligibility.reason === "GRADUATED_WITHOUT_EXTENSION") {
      throw AppError.forbidden(
        "You have graduated and do not have an active extension, so there are no dues to pay. Contact the NACOS executives if you believe this is wrong.",
        "GRADUATED_NO_EXTENSION"
      );
    }
    throw AppError.forbidden("Your student record is not eligible to make a payment. Contact a NACOS administrator.", eligibility.reason);
  }

  const currentSession = await prisma.academicSession.findFirst({ where: { isCurrent: true } });
  if (!currentSession) throw AppError.badRequest("No academic session is currently active.", "NO_ACTIVE_SESSION");

  // An extension is granted for a specific session (usually the spill-over
  // session). A graduate whose extension belongs to a different session must
  // not be charged the current session's dues.
  if (student.status === "GRADUATED" && student.hasExtension && student.extensionSessionId && student.extensionSessionId !== currentSession.id) {
    throw AppError.forbidden(
      "Your extension applies to a different academic session, so there are no dues to pay in this session.",
      "EXTENSION_SESSION_MISMATCH"
    );
  }

  // Server resolves the applicable dues AND its amount — the request body
  // never carries an amount, dues id override, or session id (Section 13).
  const dues = await resolveApplicableDues(student, currentSession.id);
  if (!dues) throw AppError.badRequest("There are no dues configured for you this session.", "NO_DUES");

  const alreadyPaid = await prisma.transaction.findFirst({ where: { studentId: student.id, duesId: dues.id, status: "SUCCESS" } });
  if (alreadyPaid) throw AppError.conflict("This due has already been paid.", "ALREADY_PAID");

  const existingActive = await findActiveTransaction(student.id, dues.id);
  if (existingActive) {
    return handleExistingActiveTransaction(existingActive);
  }

  const { created, transaction } = await createInitiatedTransactionSafely(student, dues, input.ctx);
  if (!created) {
    // A concurrent request won the Serializable race inside
    // createInitiatedTransactionSafely itself (see that function's
    // docstring). This request must NOT proceed to call Paystack using the
    // winner's reference — Paystack would see a second initialize call for
    // an already-used reference, and this request's own failure-handling
    // would then incorrectly mark the OTHER request's transaction FAILED.
    // (An earlier version of this function checked `transaction.status !==
    // "INITIATED"` instead of the `created` flag to decide this, which
    // missed exactly this window — the winner's row is often still
    // INITIATED at the instant the loser's retry observes it.)
    return handleExistingActiveTransaction(transaction);
  }

  try {
    const channels = await getEnabledChannels();
    const paystackResp = await paystackService.initializeTransaction({
      email: input.email,
      amount: Number(dues.amountKobo),
      reference: transaction.reference,
      currency: dues.currency,
      callback_url: `${env.APP_URL}/payment/callback`,
      channels,
      metadata: {
        studentId: student.id,
        matricNumber: student.matricNumber,
        duesId: dues.id,
        sessionId: currentSession.id,
      },
    });

    return await prisma.$transaction(async (tx) => {
      assertValidTransition("INITIATED", "PENDING");
      const updated = await tx.transaction.update({
        where: { id: transaction.id },
        data: {
          status: "PENDING",
          authorizationUrl: paystackResp.authorization_url,
          accessCode: paystackResp.access_code,
          paystackReference: paystackResp.reference,
        },
      });
      await tx.paymentEvent.create({
        data: {
          transactionId: transaction.id,
          eventType: "STATUS_CHANGED",
          fromStatus: "INITIATED",
          toStatus: "PENDING",
          payload: { authorization_url: paystackResp.authorization_url },
        },
      });
      return updated;
    });
  } catch (err) {
    await prisma.$transaction(async (tx) => {
      await tx.transaction.update({ where: { id: transaction.id }, data: { status: "FAILED", gatewayResponse: "Failed to initialize with payment provider." } });
      await tx.paymentEvent.create({
        data: { transactionId: transaction.id, eventType: "STATUS_CHANGED", fromStatus: "INITIATED", toStatus: "FAILED", payload: { error: err instanceof Error ? err.message : String(err) } },
      });
    });
    throw err;
  }
}

// ---------------------------------------------------------------------------
// The single reconciliation function — webhook AND polling both call this.
// There is deliberately no second code path anywhere that writes SUCCESS.
// ---------------------------------------------------------------------------
async function reconcileTransactionWithPaystackData(
  transactionId: string,
  data: PaystackVerifyResponseData,
  source: "WEBHOOK" | "POLL"
): Promise<{ transaction: Awaited<ReturnType<typeof prisma.transaction.findUniqueOrThrow>>; mismatch: boolean }> {
  return prisma.$transaction(async (tx) => {
    const transaction = await tx.transaction.findUniqueOrThrow({ where: { id: transactionId } });

    // Section 13/14.7 — validate amount & currency against OUR trusted
    // record before believing anything Paystack says about this reference.
    const paystackAmount = BigInt(Math.round(data.amount));
    if (paystackAmount !== transaction.amountKobo || data.currency !== transaction.currency) {
      await logSecurityEvent({
        eventType: "PAYMENT_AMOUNT_MISMATCH",
        severity: "CRITICAL",
        details: {
          transactionId,
          expectedAmountKobo: transaction.amountKobo.toString(),
          expectedCurrency: transaction.currency,
          paystackAmountKobo: paystackAmount.toString(),
          paystackCurrency: data.currency,
          source,
        },
      });
      await tx.paymentEvent.create({
        data: { transactionId, eventType: "AMOUNT_MISMATCH_FLAGGED", payload: { paystackAmount: paystackAmount.toString(), paystackCurrency: data.currency } },
      });
      return { transaction, mismatch: true };
    }

    const mappedStatus = mapPaystackStatus(data.status);

    if (transaction.status === mappedStatus || isTerminal(transaction.status)) {
      // Idempotent: duplicate webhook re-confirming a status we already
      // recorded, or a late/out-of-order signal after we already reached a
      // terminal state. Record that we saw it, change nothing.
      await tx.paymentEvent.create({
        data: { transactionId, eventType: `${source}_RECEIVED`, payload: { paystackStatus: data.status, note: "no-op, already at or past this state" } },
      });
      return { transaction, mismatch: false };
    }

    assertValidTransition(transaction.status, mappedStatus);

    const updated = await tx.transaction.update({
      where: { id: transactionId },
      data: {
        status: mappedStatus,
        channel: mapPaystackChannel(data.channel),
        paystackTransactionId: BigInt(data.id),
        paystackReference: data.reference,
        gatewayResponse: data.gateway_response,
        paidAt: data.paid_at ? new Date(data.paid_at) : undefined,
      },
    });

    await tx.paymentEvent.create({
      data: {
        transactionId,
        eventType: `${source}_RECEIVED`,
        fromStatus: transaction.status,
        toStatus: mappedStatus,
        payload: { paystackStatus: data.status, channel: data.channel },
      },
    });

    if (mappedStatus === "SUCCESS") {
      await issueReceiptForTransaction(tx, updated);
      await applyGraduationIfEligible(tx, updated.studentId, updated.sessionId);
    }

    return { transaction: updated, mismatch: false };
  });
}

// ---------------------------------------------------------------------------
// Polling verification (student-facing, called from the "Verifying your
// payment..." screen after returning from Paystack Checkout)
// ---------------------------------------------------------------------------
export async function verifyPaymentForStudent(reference: string, studentId: string) {
  const transaction = await prisma.transaction.findFirst({
    where: { reference, studentId },
    include: { receipt: true, dues: true },
  });
  if (!transaction) throw AppError.notFound("Transaction not found.");

  if (isTerminal(transaction.status) || transaction.status === "SUCCESS") {
    return transaction;
  }

  const data = await paystackService.verifyTransaction(transaction.paystackReference ?? transaction.reference);
  await reconcileTransactionWithPaystackData(transaction.id, data, "POLL");

  return prisma.transaction.findUniqueOrThrow({ where: { id: transaction.id }, include: { receipt: true, dues: true } });
}

// ---------------------------------------------------------------------------
// Webhook handling
// ---------------------------------------------------------------------------
export function verifyWebhookSignature(rawBody: Buffer, signatureHeader: string | undefined): boolean {
  if (!signatureHeader) return false;
  const computed = crypto.createHmac("sha512", env.PAYSTACK_SECRET_KEY).update(rawBody).digest("hex");
  const a = Buffer.from(computed, "utf8");
  const b = Buffer.from(signatureHeader, "utf8");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export async function handlePaystackWebhook(rawBody: Buffer, signatureHeader: string | undefined) {
  const signatureValid = verifyWebhookSignature(rawBody, signatureHeader);

  let payload: { event: string; data: PaystackVerifyResponseData } | null = null;
  try {
    payload = JSON.parse(rawBody.toString("utf8"));
  } catch {
    payload = null;
  }

  if (!signatureValid) {
    await logSecurityEvent({
      eventType: "INVALID_WEBHOOK_SIGNATURE",
      severity: "CRITICAL",
      details: { event: payload?.event, reference: payload?.data?.reference },
    });
    await prisma.webhookEvent.create({
      data: {
        eventType: payload?.event ?? "UNKNOWN",
        paystackTransactionId: payload?.data?.id ? BigInt(payload.data.id) : undefined,
        paystackReference: payload?.data?.reference,
        signatureValid: false,
        rawPayload: (payload ?? { raw: rawBody.toString("utf8") }) as Prisma.InputJsonValue,
        processingError: "Invalid signature — not processed",
      },
    });
    throw AppError.unauthorized("Invalid webhook signature.", "INVALID_SIGNATURE");
  }

  if (!payload) {
    throw AppError.badRequest("Malformed webhook payload.", "MALFORMED_PAYLOAD");
  }

  // Idempotency key: (event type, Paystack transaction id) — Paystack does
  // not send a dedicated event id, and retries the same delivery for up to
  // 72 hours. The unique constraint on webhook_events does the real work;
  // this create() either succeeds once or throws P2002 on every retry.
  let webhookEventId: string;
  try {
    const record = await prisma.webhookEvent.create({
      data: {
        eventType: payload.event,
        paystackTransactionId: BigInt(payload.data.id),
        paystackReference: payload.data.reference,
        signatureValid: true,
        rawPayload: payload as unknown as Prisma.InputJsonValue,
      },
    });
    webhookEventId = record.id;
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
      logger.info({ event: payload.event, reference: payload.data.reference }, "Duplicate webhook delivery ignored");
      return { duplicate: true };
    }
    throw err;
  }

  if (payload.event !== "charge.success") {
    await handleNonChargeSuccessEvent(payload.event, payload.data, webhookEventId);
    return { ignored: true, event: payload.event };
  }

  const transaction = await prisma.transaction.findFirst({
    where: { OR: [{ reference: payload.data.reference }, { paystackReference: payload.data.reference }] },
  });

  if (!transaction) {
    await logSecurityEvent({
      eventType: "WEBHOOK_UNKNOWN_REFERENCE",
      severity: "HIGH",
      details: { reference: payload.data.reference },
    });
    await prisma.webhookEvent.update({
      where: { id: webhookEventId },
      data: { processed: true, processedAt: new Date(), processingError: "No matching local transaction" },
    });
    return { unknownReference: true };
  }

  // Defense in depth: re-verify against Paystack's own verify endpoint
  // rather than trusting the webhook body's data in isolation — this is
  // Paystack's own documented recommendation, and it also means a
  // hypothetically-valid-signature-but-stale payload can't cause harm.
  try {
    const verified = await paystackService.verifyTransaction(transaction.reference);
    const { transaction: updated } = await reconcileTransactionWithPaystackData(transaction.id, verified, "WEBHOOK");

    await prisma.webhookEvent.update({
      where: { id: webhookEventId },
      data: { processed: true, processedAt: new Date(), transactionId: transaction.id },
    });

    if (updated.status === "SUCCESS") {
      await queuePaymentSuccessEmail(updated.id).catch((err) =>
        logger.error({ err, transactionId: updated.id }, "Failed to queue payment success email")
      );
    }

    return { processed: true, transactionId: updated.id, status: updated.status };
  } catch (err) {
    // Record the failure ON the row rather than leaving it silently stuck
    // at processed:false with only a log line as evidence — this is what
    // makes the failure actually findable later (e.g. via a query for
    // `processed = false` webhook_events) instead of relying on someone
    // having been watching the logs at the exact moment it happened. The
    // controller's own catch still returns Paystack a 200 regardless (see
    // webhook.controller.ts), so this does not cause a retry storm; the
    // transaction remains recoverable via the student's next status poll
    // or the admin reconciliation job either way.
    await prisma.webhookEvent.update({
      where: { id: webhookEventId },
      data: { processingError: err instanceof Error ? err.message : String(err), transactionId: transaction.id },
    });
    throw err;
  }
}

/**
 * Paystack sends several event types beyond `charge.success` — confirmed
 * via their docs: charge.dispute.create/.remind/.resolve for chargebacks,
 * refund.processed/.failed/.pending/.processing for refunds, plus DVA,
 * subscription, and identity-verification events this platform doesn't use.
 *
 * The state machine has SUCCESS -> REVERSED/REFUNDED specifically for the
 * dispute/refund outcomes, but automatically applying that transition here
 * would require trusting this build's understanding of the exact `data`
 * shape those event types carry (which reference/identifier field maps
 * back to our transaction, whether amount is the full or partial amount,
 * etc.) — not confirmed to the same level of certainty as the
 * `charge.success` shape this codebase actively verified against Paystack.
 * Silently guessing at that mapping for an irreversible money-status change
 * is worse than not automating it: a wrong auto-reversal is a real
 * financial mistake, not just a missed convenience.
 *
 * So: dispute/refund events are surfaced loudly (HIGH security event with
 * the full raw payload attached) for an admin to action via the existing,
 * audited manualCorrection flow — see docs/06-implementation-plan.md for
 * this being tracked as the concrete next step to close, once the exact
 * payload shape is confirmed against a live Paystack test-mode dispute.
 * Everything else Paystack might send is recorded but not flagged.
 */
async function handleNonChargeSuccessEvent(
  eventType: string,
  data: PaystackVerifyResponseData,
  webhookEventId: string
): Promise<void> {
  const isMoneyReversalEvent = /^(charge\.dispute\.(create|resolve)|refund\.(processed|failed))$/.test(eventType);

  if (isMoneyReversalEvent) {
    await logSecurityEvent({
      eventType: "PAYSTACK_REVERSAL_EVENT_NEEDS_REVIEW",
      severity: "HIGH",
      details: { paystackEvent: eventType, reference: data?.reference, paystackTransactionId: data?.id },
    });
    logger.warn(
      { eventType, reference: data?.reference },
      "Received a Paystack dispute/refund event — this needs an admin to manually review and apply the correction; it is not auto-processed (see code comment above handleNonChargeSuccessEvent)."
    );
  }

  await prisma.webhookEvent.update({
    where: { id: webhookEventId },
    data: {
      processed: true,
      processedAt: new Date(),
      processingError: isMoneyReversalEvent ? "Dispute/refund event — flagged for manual admin review, not auto-applied" : undefined,
    },
  });
}

// ---------------------------------------------------------------------------
// Admin-facing
// ---------------------------------------------------------------------------
export async function listTransactionsAdmin(
  scope: ActorScope,
  params: {
    search?: string;
    status?: TransactionStatus;
    channel?: PaymentChannel;
    sessionId?: string;
    departmentId?: string;
    from?: Date;
    to?: Date;
    page: number;
    pageSize: number;
  }
) {
  const where: Prisma.TransactionWhereInput = {
    ...transactionScopeWhere(scope),
    ...(params.status ? { status: params.status } : {}),
    ...(params.channel ? { channel: params.channel } : {}),
    ...(params.sessionId ? { sessionId: params.sessionId } : {}),
    ...(params.from || params.to
      ? { createdAt: { gte: params.from, lte: params.to } }
      : {}),
    ...(params.departmentId ? { student: { departmentId: params.departmentId } } : {}),
    ...(params.search
      ? {
          OR: [
            { reference: { contains: params.search, mode: "insensitive" } },
            { paystackReference: { contains: params.search, mode: "insensitive" } },
            { student: { matricNumber: { contains: params.search, mode: "insensitive" } } },
            { student: { fullName: { contains: params.search, mode: "insensitive" } } },
          ],
        }
      : {}),
  };

  const [items, total] = await Promise.all([
    prisma.transaction.findMany({
      where,
      include: {
        student: { select: { fullName: true, matricNumber: true, department: { select: { name: true } } } },
        dues: { select: { title: true } },
        receipt: { select: { receiptNumber: true } },
      },
      orderBy: { createdAt: "desc" },
      skip: (params.page - 1) * params.pageSize,
      take: params.pageSize,
    }),
    prisma.transaction.count({ where }),
  ]);

  return { items, total, page: params.page, pageSize: params.pageSize, totalPages: Math.ceil(total / params.pageSize) };
}

export async function getTransactionAdmin(scope: ActorScope, id: string) {
  const transaction = await prisma.transaction.findUnique({
    where: { id },
    include: {
      // `department: true` here matters: TransactionDetailPage.tsx reads
      // student.department.name directly, and a flat `student: true`
      // would leave that relation unloaded (undefined at runtime, not an
      // empty object) — crashing that page on every single view.
      student: { include: { department: true, faculty: true } },
      dues: true,
      receipt: true,
      events: { orderBy: { createdAt: "asc" } },
      webhookEvents: true,
    },
  });
  if (!transaction) throw AppError.notFound("Transaction not found.");

  // A scoped admin must not be able to read another department's transaction
  // by guessing its id. Return the same 404 as a genuinely missing row so the
  // endpoint cannot be used to probe for existence.
  if (!isWithinScope(scope, { departmentId: transaction.student.departmentId, facultyId: transaction.student.facultyId })) {
    throw AppError.notFound("Transaction not found.");
  }
  return transaction;
}

/**
 * The ONLY way a transaction's status can be changed by a human rather than
 * by Paystack's own data. Requires a reason, is fully audited, and still
 * goes through the same state-machine guard as every other write —
 * Section 25/51: "never allow admins to casually overwrite payment history."
 */
export async function manuallyCorrectTransaction(input: {
  transactionId: string;
  newStatus: TransactionStatus;
  reason: string;
  actorUserId: string;
  scope?: ActorScope;
  ctx: { ipAddress?: string; userAgent?: string };
}) {
  if (!input.reason?.trim() || input.reason.trim().length < 10) {
    throw AppError.badRequest("A detailed reason (10+ characters) is required for a manual correction.", "REASON_REQUIRED");
  }

  return prisma.$transaction(async (tx) => {
    const transaction = await tx.transaction.findUniqueOrThrow({
      where: { id: input.transactionId },
      include: { student: { select: { departmentId: true, facultyId: true } } },
    });
    if (
      input.scope &&
      !isWithinScope(input.scope, { departmentId: transaction.student.departmentId, facultyId: transaction.student.facultyId })
    ) {
      throw AppError.notFound("Transaction not found.");
    }
    assertValidTransition(transaction.status, input.newStatus);

    const updated = await tx.transaction.update({
      where: { id: input.transactionId },
      data: {
        status: input.newStatus,
        correctedById: input.actorUserId,
        correctionReason: input.reason,
        correctedAt: new Date(),
      },
    });

    await tx.paymentEvent.create({
      data: {
        transactionId: input.transactionId,
        eventType: "CORRECTED",
        fromStatus: transaction.status,
        toStatus: input.newStatus,
        payload: { reason: input.reason, actorUserId: input.actorUserId },
      },
    });

    await logAudit(
      {
        actorUserId: input.actorUserId,
        action: "TRANSACTION_MANUAL_CORRECTION",
        entityType: "Transaction",
        entityId: input.transactionId,
        oldValue: { status: transaction.status },
        newValue: { status: input.newStatus },
        reason: input.reason,
        ipAddress: input.ctx.ipAddress,
        userAgent: input.ctx.userAgent,
      },
      tx
    );

    if (input.newStatus === "SUCCESS") {
      await issueReceiptForTransaction(tx, updated);
      await applyGraduationIfEligible(tx, updated.studentId, updated.sessionId);
    }
    if (input.newStatus === "REVERSED" || input.newStatus === "REFUNDED") {
      await tx.receipt.updateMany({
        where: { transactionId: input.transactionId, revokedAt: null },
        data: { revokedAt: new Date(), revokedReason: input.reason },
      });
    }

    return updated;
  });
}

/** Exported for the reconciliation job in admin.service.ts, which fetches
 * Paystack's transaction list directly and needs the same idempotent write
 * path used by webhook/poll for any local record it decides to fix. */
export { reconcileTransactionWithPaystackData };

/** Scheduled sweep for stale INITIATED/PENDING rows nobody ever returned to
 * confirm/poll (browser closed, network died, etc). Intended to run every
 * few minutes — see src/jobs/sweepAbandonedTransactions.ts. */
export async function sweepExpiredTransactions(): Promise<number> {
  const stale = await prisma.transaction.findMany({
    where: { status: { in: ["INITIATED", "PENDING"] }, expiresAt: { lt: new Date() } },
  });

  for (const t of stale) {
    await prisma.$transaction(async (tx) => {
      const target: TransactionStatus = t.status === "INITIATED" ? "FAILED" : "ABANDONED";
      await tx.transaction.update({ where: { id: t.id }, data: { status: target } });
      await tx.paymentEvent.create({
        data: { transactionId: t.id, eventType: "STATUS_CHANGED", fromStatus: t.status, toStatus: target, payload: { reason: "expired_sweep" } },
      });
    });
  }
  return stale.length;
}
