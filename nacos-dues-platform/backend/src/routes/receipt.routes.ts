import { Router } from "express";
import * as receiptController from "../controllers/receipt.controller";
import { authenticate, requireStudent } from "../middleware/auth";

const router = Router();

router.get("/", authenticate, requireStudent, receiptController.listOwnReceipts);
router.get("/:id", authenticate, requireStudent, receiptController.getOwnReceipt);

export default router;
