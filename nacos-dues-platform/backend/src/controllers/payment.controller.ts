import { Request, Response } from "express";
import { z } from "zod";
import { asyncHandler } from "../utils/asyncHandler";
import * as paymentService from "../services/payment.service";
import { prisma } from "../config/prisma";
import { AppError } from "../utils/AppError";
import { listTransactionsQuerySchema, manualCorrectionSchema } from "../validators/payment.validators";
import { actorScopeFromUser } from "../utils/scope";

type ListTransactionsQuery = z.infer<typeof listTransactionsQuerySchema>;
type ManualCorrectionBody = z.infer<typeof manualCorrectionSchema>;

function requestCtx(req: Request) {
  return { ipAddress: req.ip, userAgent: req.get("user-agent") ?? undefined };
}

export const initializePayment = asyncHandler(async (req: Request, res: Response) => {
  const user = await prisma.user.findUniqueOrThrow({ where: { id: req.user!.sub } });
  const transaction = await paymentService.initializePayment({
    studentId: req.user!.studentId!,
    email: user.email,
    ctx: requestCtx(req),
  });
  res.status(201).json({
    transaction: {
      id: transaction.id,
      reference: transaction.reference,
      status: transaction.status,
      authorizationUrl: transaction.authorizationUrl,
      amountKobo: transaction.amountKobo.toString(),
    },
  });
});

export const verifyPayment = asyncHandler(async (req: Request, res: Response) => {
  const transaction = await paymentService.verifyPaymentForStudent(req.params.reference, req.user!.studentId!);
  res.status(200).json({ transaction });
});

// --- Admin ---
export const listTransactions = asyncHandler(async (req: Request, res: Response) => {
  const result = await paymentService.listTransactionsAdmin(
    actorScopeFromUser(req.user),
    req.query as unknown as ListTransactionsQuery
  );
  res.status(200).json(result);
});

export const getTransaction = asyncHandler(async (req: Request, res: Response) => {
  const transaction = await paymentService.getTransactionAdmin(actorScopeFromUser(req.user), req.params.id);
  res.status(200).json({ transaction });
});

export const manualCorrection = asyncHandler(async (req: Request, res: Response) => {
  if (!req.user) throw AppError.unauthorized();
  const body = req.body as ManualCorrectionBody;
  const transaction = await paymentService.manuallyCorrectTransaction({
    transactionId: req.params.id,
    newStatus: body.newStatus,
    reason: body.reason,
    actorUserId: req.user.sub,
    scope: actorScopeFromUser(req.user),
    ctx: requestCtx(req),
  });
  res.status(200).json({ transaction });
});
