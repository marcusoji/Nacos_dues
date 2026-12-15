import { Router } from "express";
import authRoutes from "./auth.routes";
import studentRoutes from "./student.routes";
import duesRoutes from "./dues.routes";
import paymentRoutes from "./payment.routes";
import webhookRoutes from "./webhook.routes";
import receiptRoutes from "./receipt.routes";
import verifyRoutes from "./verify.routes";
import adminRoutes from "./admin.routes";
import reportRoutes from "./report.routes";
import offlinePaymentRoutes from "./offlinePayment.routes";

const router = Router();

router.use("/auth", authRoutes);
router.use("/students", studentRoutes);
router.use("/dues", duesRoutes);
router.use("/payments", paymentRoutes);
router.use("/webhooks", webhookRoutes);
router.use("/receipts", receiptRoutes);
router.use("/verify", verifyRoutes);
router.use("/admin", adminRoutes);
router.use("/reports", reportRoutes);
router.use("/offline-payments", offlinePaymentRoutes);

router.get("/health", (_req, res) => res.status(200).json({ status: "ok", timestamp: new Date().toISOString() }));

export default router;
