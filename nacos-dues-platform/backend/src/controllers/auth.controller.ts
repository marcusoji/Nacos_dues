import { CookieOptions, Request, Response } from "express";
import { asyncHandler } from "../utils/asyncHandler";
import * as authService from "../services/auth.service";
import * as mfaService from "../services/mfa.service";
import { prisma } from "../config/prisma";
import { env } from "../config/env";
import { AppError } from "../utils/AppError";

function requestCtx(req: Request) {
  return { ipAddress: req.ip, userAgent: req.get("user-agent") ?? undefined };
}

// httpOnly + Secure + SameSite=Lax cookies — never localStorage (Section 26).
// SameSite=Lax (not Strict) so a student following an email link back into
// the app still carries their session; CSRF exposure from this is mitigated
// by requiring state-changing requests to be same-origin fetches, which the
// CORS allowlist in middleware/security.ts already enforces.
const accessCookieOptions: CookieOptions = {
  httpOnly: true,
  secure: env.isProduction,
  sameSite: "lax",
  domain: env.isProduction ? env.COOKIE_DOMAIN : undefined,
  maxAge: 15 * 60 * 1000,
  path: "/",
};

const refreshCookieOptions: CookieOptions = {
  ...accessCookieOptions,
  maxAge: 30 * 24 * 60 * 60 * 1000,
  path: "/api/auth",
};

function setSessionCookies(res: Response, accessToken: string, refreshToken: string) {
  res.cookie("access_token", accessToken, accessCookieOptions);
  res.cookie("refresh_token", refreshToken, refreshCookieOptions);
}

function clearSessionCookies(res: Response) {
  res.clearCookie("access_token", { ...accessCookieOptions, maxAge: undefined });
  res.clearCookie("refresh_token", { ...refreshCookieOptions, maxAge: undefined });
}

export const register = asyncHandler(async (req: Request, res: Response) => {
  const result = await authService.registerStudent({ ...req.body, ctx: requestCtx(req) });
  setSessionCookies(res, result.accessToken, result.refreshToken);
  res.status(201).json({ student: result.student, roles: result.roles });
});

export const login = asyncHandler(async (req: Request, res: Response) => {
  const result = await authService.login({ ...req.body, ctx: requestCtx(req) });
  if (result.mfaRequired) {
    res.status(200).json({ mfaRequired: true, userId: result.userId });
    return;
  }
  setSessionCookies(res, result.accessToken, result.refreshToken);
  res.status(200).json({ mfaRequired: false, roles: result.roles });
});

export const verifyMfa = asyncHandler(async (req: Request, res: Response) => {
  const result = await authService.verifyMfaAndIssueSession({ ...req.body, ctx: requestCtx(req) });
  setSessionCookies(res, result.accessToken, result.refreshToken);
  res.status(200).json({ roles: result.roles });
});

export const refresh = asyncHandler(async (req: Request, res: Response) => {
  const refreshToken = req.cookies?.refresh_token as string | undefined;
  if (!refreshToken) throw AppError.unauthorized("No session to refresh.", "NO_REFRESH_TOKEN");
  const result = await authService.refreshSession({ refreshToken, ctx: requestCtx(req) });
  setSessionCookies(res, result.accessToken, result.refreshToken);
  res.status(200).json({ roles: result.roles });
});

export const logout = asyncHandler(async (req: Request, res: Response) => {
  const refreshToken = req.cookies?.refresh_token as string | undefined;
  if (refreshToken) await authService.revokeRefreshToken(refreshToken);
  clearSessionCookies(res);
  res.status(204).send();
});

export const me = asyncHandler(async (req: Request, res: Response) => {
  const user = await prisma.user.findUniqueOrThrow({
    where: { id: req.user!.sub },
    select: {
      id: true,
      email: true,
      mfaEnabled: true,
      adminScopeType: true,
      adminScopeFaculty: { select: { id: true, name: true } },
      adminScopeDepartment: { select: { id: true, name: true } },
      student: { select: { id: true, fullName: true, matricNumber: true, level: true, status: true, hasExtension: true } },
    },
  });
  res.status(200).json({ user, roles: req.user!.roles, permissions: req.user!.permissions });
});

export const forgotPassword = asyncHandler(async (req: Request, res: Response) => {
  const rawToken = await authService.requestPasswordReset(req.body.email);
  // TODO(notification.service): wire this into an actual "reset your
  // password" email template once product content is finalized — currently
  // logged server-side only so local dev / this build can be exercised
  // end-to-end without an email provider configured. See PROGRESS.md.
  if (rawToken && !env.isProduction) {
    // eslint-disable-next-line no-console
    console.log(`[DEV ONLY] Password reset token for ${req.body.email}: ${rawToken}`);
  }
  res.status(200).json({ message: "If that email exists, a reset link has been sent." });
});

export const resetPassword = asyncHandler(async (req: Request, res: Response) => {
  await authService.resetPassword(req.body.token, req.body.newPassword);
  res.status(200).json({ message: "Password updated. Please log in." });
});

// --- MFA enrollment (self-service, any authenticated user) ---
export const startMfaEnrollment = asyncHandler(async (req: Request, res: Response) => {
  const user = await prisma.user.findUniqueOrThrow({ where: { id: req.user!.sub } });
  const result = await mfaService.startMfaEnrollment(user.id, user.email);
  res.status(200).json({ qrDataUrl: result.qrDataUrl, secret: result.secret });
});

export const confirmMfaEnrollment = asyncHandler(async (req: Request, res: Response) => {
  await mfaService.confirmMfaEnrollment(req.user!.sub, req.body.totpCode);
  res.status(200).json({ message: "MFA enabled." });
});
