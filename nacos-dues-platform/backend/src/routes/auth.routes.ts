import { Router } from "express";
import * as authController from "../controllers/auth.controller";
import { authenticate } from "../middleware/auth";
import { authLimiter } from "../middleware/rateLimiter";
import { validate } from "../middleware/validate";
import {
  registerSchema,
  loginSchema,
  mfaVerifySchema,
  mfaEnrollConfirmSchema,
  forgotPasswordSchema,
  resetPasswordSchema,
} from "../validators/auth.validators";

const router = Router();

router.post("/register", authLimiter, validate({ body: registerSchema }), authController.register);
router.post("/login", authLimiter, validate({ body: loginSchema }), authController.login);
router.post("/mfa/verify", authLimiter, validate({ body: mfaVerifySchema }), authController.verifyMfa);
router.post("/refresh", authController.refresh);
router.post("/logout", authController.logout);
router.get("/me", authenticate, authController.me);

router.post("/forgot-password", authLimiter, validate({ body: forgotPasswordSchema }), authController.forgotPassword);
router.post("/reset-password", authLimiter, validate({ body: resetPasswordSchema }), authController.resetPassword);

router.post("/mfa/enroll/start", authenticate, authController.startMfaEnrollment);
router.post("/mfa/enroll/confirm", authenticate, validate({ body: mfaEnrollConfirmSchema }), authController.confirmMfaEnrollment);

export default router;
