import { NextFunction, Request, Response } from "express";
import jwt from "jsonwebtoken";
import { AppError } from "../utils/AppError";
import { verifyAccessToken } from "../utils/tokens";
import { PermissionCode } from "../constants/permissions";
import { prisma } from "../config/prisma";
import { logSecurityEvent } from "../services/audit.service";

/**
 * Reads the access token from the httpOnly cookie (never from a header or
 * localStorage — see Section 26). Populates req.user on success. This is
 * intentionally the ONLY place that trusts a JWT; everything downstream
 * trusts req.user, not the raw token.
 */
export async function authenticate(req: Request, res: Response, next: NextFunction): Promise<void> {
  const token = req.cookies?.access_token as string | undefined;
  if (!token) {
    next(AppError.unauthorized());
    return;
  }

  try {
    const payload = verifyAccessToken(token);

    // Defense in depth: confirm the user still exists, isn't suspended, and
    // isn't soft-deleted, even though the JWT itself is still valid. Catches
    // "admin was just deactivated but their token has 14 more minutes."
    const user = await prisma.user.findUnique({ where: { id: payload.sub } });
    if (!user || user.deletedAt || user.status !== "ACTIVE") {
      next(AppError.unauthorized("Session is no longer valid.", "SESSION_INVALID"));
      return;
    }

    req.user = payload;
    next();
  } catch (err) {
    if (err instanceof jwt.TokenExpiredError) {
      next(AppError.unauthorized("Session expired.", "TOKEN_EXPIRED"));
      return;
    }
    next(AppError.unauthorized("Invalid session.", "TOKEN_INVALID"));
  }
}

/** Optional-auth variant for endpoints usable both logged-in and anonymously
 * (none currently, kept for completeness / future public+personalized routes). */
export async function authenticateOptional(req: Request, _res: Response, next: NextFunction): Promise<void> {
  const token = req.cookies?.access_token as string | undefined;
  if (!token) {
    next();
    return;
  }
  try {
    req.user = verifyAccessToken(token);
  } catch {
    // ignore — treated as anonymous
  }
  next();
}

export function requirePermission(...permissions: PermissionCode[]) {
  return async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
    if (!req.user) {
      next(AppError.unauthorized());
      return;
    }
    const hasAll = permissions.every((p) => req.user!.permissions.includes(p));
    if (!hasAll) {
      await logSecurityEvent({
        eventType: "PERMISSION_DENIED",
        severity: "MEDIUM",
        actorUserId: req.user.sub,
        ipAddress: req.ip,
        details: { requiredPermissions: permissions, path: req.path },
      });
      next(AppError.forbidden());
      return;
    }
    next();
  };
}

export function requireAnyRole(...roles: string[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.user || !roles.some((r) => req.user!.roles.includes(r))) {
      next(AppError.forbidden());
      return;
    }
    next();
  };
}

/** Ensures the authenticated user IS a student (has a linked student
 * profile) — used on every /api/students/me/* and /api/payments/* route so
 * a student can only ever act on their own data, never another student's
 * (prevents IDOR — Section 26). */
export function requireStudent(req: Request, _res: Response, next: NextFunction): void {
  if (!req.user?.studentId) {
    next(AppError.forbidden("This action requires a student account.", "NOT_A_STUDENT"));
    return;
  }
  next();
}
