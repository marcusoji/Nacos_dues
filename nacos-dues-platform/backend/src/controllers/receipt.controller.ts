import { Request, Response } from "express";
import { asyncHandler } from "../utils/asyncHandler";
import * as receiptService from "../services/receipt.service";

export const listOwnReceipts = asyncHandler(async (req: Request, res: Response) => {
  const receipts = await receiptService.listOwnReceipts(req.user!.studentId!);
  res.status(200).json({ receipts });
});

export const getOwnReceipt = asyncHandler(async (req: Request, res: Response) => {
  const receipt = await receiptService.getReceiptForStudent(req.params.id, req.user!.studentId!);
  res.status(200).json({ receipt });
});
