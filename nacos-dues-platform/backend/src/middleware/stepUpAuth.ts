import { NextFunction, Request, Response } from "express";
import { prisma } from "../config/prisma";
import { verifyPassword } from "../utils/password";
import { AppError } from "../utils/AppError";
import { logSecurityEvent } from "../services/audit.service";

/**
 * Section 27: "Sensitive admin actions should require additional
 * confirmation." Concretely, that means the request body must include the
 * caller's current password (`confirmPassword`) even though their session
 * is already valid — a stolen/idle session alone is not enough to change a
 * dues amount, import students, or correct a payment record.
 *
 * Usage: router.post("/dues/:id/amount", authenticate, requirePermission(...),
 *   requireStepUp("DUES_AMOUNT_CHANGE"), controller)
 */
export function requireStepUp(actionName: string) {
  return async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
    try {
      const password = req.body?.confirmPassword as string | undefined;
      if (!password) {
        next(AppError.badRequest("Please re-enter your password to confirm this action.", "STEP_UP_REQUIRED"));
        return;
      }

      const user = await prisma.user.findUniqueOrThrow({ where: { id: req.user!.sub } });
      const valid = await verifyPassword(user.passwordHash, password);
      if (!valid) {
        await logSecurityEvent({
          eventType: "STEP_UP_AUTH_FAILED",
          severity: "HIGH",
          actorUserId: user.id,
          ipAddress: req.ip,
          details: { actionName },
        });
        next(AppError.unauthorized("Password confirmation failed.", "STEP_UP_FAILED"));
        return;
      }

      // Strip the confirmation password out before it reaches business
      // logic / audit payloads — it has done its job.
      delete req.body.confirmPassword;
      next();
    } catch (err) {
      next(err);
    }
  };
}
