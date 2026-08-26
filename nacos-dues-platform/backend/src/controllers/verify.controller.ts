import { Request, Response } from "express";
import { asyncHandler } from "../utils/asyncHandler";
import * as receiptService from "../services/receipt.service";

export const verifyReceipt = asyncHandler(async (req: Request, res: Response) => {
  const result = await receiptService.verifyReceiptPublic(req.params.receiptNumber);
  // Always 200 — "not found" is meaningful information for this endpoint's
  // caller (a student or employer checking legitimacy), not an error state.
  res.status(200).json(result);
});
