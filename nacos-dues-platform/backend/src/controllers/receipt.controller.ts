import { Request, Response } from "express";
import { z } from "zod";
import { asyncHandler } from "../utils/asyncHandler";
import * as receiptService from "../services/receipt.service";
import { actorScopeFromUser } from "../utils/scope";
import {
  issueReceiptSchema,
  listPendingReceiptsQuerySchema,
  listIssuedReceiptsQuerySchema,
} from "../validators/receipt.validators";

type IssueReceiptBody = z.infer<typeof issueReceiptSchema>;
type ListPendingQuery = z.infer<typeof listPendingReceiptsQuerySchema>;
type ListIssuedQuery = z.infer<typeof listIssuedReceiptsQuerySchema>;

function requestCtx(req: Request) {
  return { ipAddress: req.ip, userAgent: req.get("user-agent") ?? undefined };
}

export const listOwnReceipts = asyncHandler(async (req: Request, res: Response) => {
  const receipts = await receiptService.listOwnReceipts(req.user!.studentId!);
  res.status(200).json({ receipts });
});

export const getOwnReceipt = asyncHandler(async (req: Request, res: Response) => {
  const receipt = await receiptService.getReceiptForStudent(req.params.id, req.user!.studentId!);
  res.status(200).json({ receipt });
});

export const listPendingReceipts = asyncHandler(async (req: Request, res: Response) => {
  const result = await receiptService.listPendingReceipts(
    actorScopeFromUser(req.user),
    req.query as unknown as ListPendingQuery
  );
  res.status(200).json(result);
});

export const listIssuedReceipts = asyncHandler(async (req: Request, res: Response) => {
  const result = await receiptService.listIssuedReceipts(
    actorScopeFromUser(req.user),
    req.query as unknown as ListIssuedQuery
  );
  res.status(200).json(result);
});

export const issueReceipt = asyncHandler(async (req: Request, res: Response) => {
  const body = req.body as IssueReceiptBody;
  const receipt = await receiptService.issueReceiptManually({
    transactionId: body.transactionId,
    sessionId: body.sessionId,
    receiptYear: body.receiptYear,
    reason: body.reason,
    actorUserId: req.user!.sub,
    scope: actorScopeFromUser(req.user),
    ctx: requestCtx(req),
  });
  res.status(201).json({ receipt });
});
