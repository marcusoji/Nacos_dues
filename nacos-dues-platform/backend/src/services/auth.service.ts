import crypto from "node:crypto";
import { User } from "@prisma/client";
import { authenticator } from "otplib";
import { prisma } from "../config/prisma";
import { env } from "../config/env";
import { AppError } from "../utils/AppError";
import { hashPassword, verifyPassword, isPasswordStrongEnough } from "../utils/password";
import {
  signAccessToken,
  generateRefreshToken,
  hashRefreshToken,
  refreshTokenExpiryDate,
} from "../utils/tokens";
import { ROLES } from "../constants/permissions";
import { logAudit, logSecurityEvent } from "./audit.service";
import { decryptSecret, encryptSecret } from "./mfa.service";
import { normalizeScope } from "../utils/scope";
import { provisionStudentAccount } from "./studentAccount.service";

interface RequestContext {
  ipAddress?: string;
  userAgent?: string;
}

/** Loads a user's roles + flattened permission codes in one query, used to
 * build the access token payload and to re-check permissions on every
 * request via the auth middleware. Direct per-user grants (e.g. the
 * `receipts:issue` capability given to selected admins) are unioned in on
 * top of role permissions. */
async function loadRolesAndPermissions(userId: string) {
  const user = await prisma.user.findUniqueOrThrow({
    where: { id: userId },
    include: {
      adminScopeDepartment: { select: { facultyId: true } },
      roles: { include: { role: { include: { permissions: { include: { permission: true } } } } } },
      directPermissions: { include: { permission: true } },
    },
  });
  const roles: string[] = user.roles.map((ur) => ur.role.name);
  const permissions: string[] = Array.from(
    new Set([
      ...user.roles.flatMap((ur) => ur.role.permissions.map((rp) => rp.permission.code)),
      ...user.directPermissions.map((up) => up.permission.code),
    ])
  );
  const scope = normalizeScope({
    adminScopeType: user.adminScopeType,
    adminScopeFacultyId: user.adminScopeFacultyId,
    adminScopeDepartmentId: user.adminScopeDepartmentId,
    adminScopeDepartmentFacultyId: user.adminScopeDepartment?.facultyId,
  });
  return { roles, permissions, scope };
}

async function issueSession(userId: string, studentId: string | undefined, ctx: RequestContext) {
  const { roles, permissions, scope } = await loadRolesAndPermissions(userId);
  const accessToken = signAccessToken({
    sub: userId,
    studentId,
    roles,
    permissions,
    scopeType: scope.scopeType,
    scopeFacultyId: scope.facultyId ?? null,
    scopeDepartmentId: scope.departmentId ?? null,
  });
  const { token: refreshToken, hash } = generateRefreshToken();

  await prisma.refreshToken.create({
    data: {
      userId,
      tokenHash: hash,
      userAgent: ctx.userAgent,
      ipAddress: ctx.ipAddress,
      expiresAt: refreshTokenExpiryDate(),
    },
  });

  return { accessToken, refreshToken, roles, permissions };
}

function normalizeNameForComparison(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ")
    .replace(/[^a-z0-9 ]/g, "");
}

/**
 * A pre-imported record is only claimable if the name the registering
 * person supplies reasonably matches the name on file — otherwise anyone
 * who learns (or guesses) a valid, unclaimed matric number could claim
 * someone else's record and see/pay their dues under that identity. Exact
 * string equality is too brittle (imported lists and self-entered names
 * routinely differ in spacing, capitalization, or word order for a middle
 * name), so this matches if every word in the shorter name appears in the
 * longer one — strict enough to block "completely different person",
 * lenient enough not to block "same person, formatted differently".
 */
export function claimedNameReasonablyMatches(imported: string, provided: string): boolean {
  const importedWords = new Set(normalizeNameForComparison(imported).split(" ").filter(Boolean));
  const providedWords = new Set(normalizeNameForComparison(provided).split(" ").filter(Boolean));
  if (importedWords.size === 0 || providedWords.size === 0) return false;
  const [shorter, longer] = importedWords.size <= providedWords.size ? [importedWords, providedWords] : [providedWords, importedWords];
  for (const word of shorter) {
    if (!longer.has(word)) return false;
  }
  return true;
}

// ---------------------------------------------------------------------------
// Registration — student self-service. Creating an ADMIN/FINANCE_OFFICER
// account is deliberately NOT possible through this path; that only happens
// via admin.service.ts createAdminUser(), gated behind SUPER_ADMIN +
// step-up auth (Section 27).
// ---------------------------------------------------------------------------
export async function registerStudent(input: {
  email: string;
  password: string;
  matricNumber: string;
  fullName: string;
  departmentId: string;
  level: string;
  phone?: string;
  ctx: RequestContext;
}) {
  const strength = isPasswordStrongEnough(input.password);
  if (!strength.ok) throw AppError.badRequest(strength.reason!, "WEAK_PASSWORD");

  const department = await prisma.department.findUnique({
    where: { id: input.departmentId },
    include: { faculty: true },
  });
  if (!department) throw AppError.badRequest("Selected department was not found.", "INVALID_DEPARTMENT");

  const existingUser = await prisma.user.findUnique({ where: { email: input.email } });
  if (existingUser) throw AppError.conflict("An account with this email already exists.", "EMAIL_TAKEN");

  // A pre-imported student record (bulk CSV import) may already exist for
  // this matric number with no linked user yet — that record should be
  // *claimed*, never duplicated. Claiming requires: (1) the matric number,
  // (2) the record not already being claimed, and (3) the name supplied at
  // registration reasonably matching the name on file — see
  // claimedNameReasonablyMatches() above. Without (3), anyone who learns a
  // valid unclaimed matric number could claim someone else's record and see
  // or pay their dues under that identity (brief §18: "do not allow
  // arbitrary users to claim another student's matric number").
  const existingStudent = await prisma.student.findUnique({ where: { matricNumber: input.matricNumber } });
  if (existingStudent && existingStudent.userId) {
    throw AppError.conflict("This matric number is already registered.", "MATRIC_TAKEN");
  }
  if (existingStudent && !claimedNameReasonablyMatches(existingStudent.fullName, input.fullName)) {
    throw AppError.conflict(
      "The name you entered doesn't match our records for this matric number. Please check your spelling, or contact a NACOS administrator if your imported details are incorrect.",
      "NAME_MISMATCH"
    );
  }

  const passwordHash = await hashPassword(input.password);

  const result = await prisma.$transaction(async (tx) => {
    const user = await tx.user.create({
      data: { email: input.email, phone: input.phone, passwordHash, status: "ACTIVE" },
    });

    const studentRole = await tx.role.findUniqueOrThrow({ where: { name: ROLES.STUDENT } });
    await tx.userRole.create({ data: { userId: user.id, roleId: studentRole.id } });

    const student = existingStudent
      ? // Claiming links the account only — department/level/matric number
        // stay as the administrator imported them. Letting a self-service
        // registration silently overwrite officially imported data would
        // undermine the point of importing an official list in the first
        // place; a student with incorrect imported details should contact
        // an admin to correct them directly (no self-service edit path for
        // imported fields exists yet — see root PROGRESS.txt).
        await tx.student.update({
          where: { id: existingStudent.id },
          data: { userId: user.id, claimedAt: new Date() },
        })
      : await tx.student.create({
          data: {
            userId: user.id,
            matricNumber: input.matricNumber,
            fullName: input.fullName,
            departmentId: input.departmentId,
            facultyId: department.facultyId,
            level: input.level,
          },
        });

    await logAudit(
      {
        actorUserId: user.id,
        actorRole: "STUDENT",
        action: existingStudent ? "STUDENT_ACCOUNT_CLAIMED" : "STUDENT_REGISTERED",
        entityType: "Student",
        entityId: student.id,
        newValue: { matricNumber: student.matricNumber, email: input.email },
        ipAddress: input.ctx.ipAddress,
        userAgent: input.ctx.userAgent,
      },
      tx
    );

    return { user, student };
  });

  const session = await issueSession(result.user.id, result.student.id, input.ctx);
  return { ...session, student: result.student };
}

// ---------------------------------------------------------------------------
// Login — progressive lockout, MFA challenge for accounts that have it
// enabled (mandatory for SUPER_ADMIN — enforced in admin.service.ts at
// account-creation time, not re-checked here to keep this function generic).
// ---------------------------------------------------------------------------
export async function login(input: {
  email?: string;
  matricNumber?: string;
  password: string;
  ctx: RequestContext;
}) {
  // Constant-shape response whether the identifier exists or not, so login
  // cannot be used to enumerate registered students or emails.
  const genericError = () => AppError.unauthorized("Invalid login details.", "INVALID_CREDENTIALS");

  let user: User | null = null;
  let resolvedStudentId: string | undefined;

  if (input.matricNumber) {
    const student = await prisma.student.findFirst({
      where: { matricNumber: { equals: input.matricNumber, mode: "insensitive" } },
      include: { user: true },
    });
    if (!student) throw genericError();
    resolvedStudentId = student.id;

    if (!student.userId) {
      // Imported students have no User until their first sign-in. Only the
      // configured default password may claim that account.
      if (input.password !== env.DEFAULT_STUDENT_PASSWORD) throw genericError();
      user = await provisionStudentAccount(student, input.ctx);
    } else if (!student.user) {
      throw genericError();
    } else {
      user = student.user;
    }
  } else if (input.email) {
    const found = await prisma.user.findUnique({ where: { email: input.email }, include: { student: true } });
    user = found;
    resolvedStudentId = found?.student?.id;
  } else {
    throw genericError();
  }

  if (!user || user.deletedAt) throw genericError();

  if (user.lockedUntil && user.lockedUntil > new Date()) {
    await logSecurityEvent({
      eventType: "LOGIN_ATTEMPT_WHILE_LOCKED",
      severity: "MEDIUM",
      actorUserId: user.id,
      ipAddress: input.ctx.ipAddress,
    });
    throw AppError.tooManyRequests(
      "This account is temporarily locked due to repeated failed attempts. Try again later.",
      "ACCOUNT_LOCKED"
    );
  }

  const validPassword = await verifyPassword(user.passwordHash, input.password);
  if (!validPassword) {
    const failedCount = user.failedLoginCount + 1;
    const shouldLock = failedCount >= env.LOGIN_LOCKOUT_THRESHOLD;
    await prisma.user.update({
      where: { id: user.id },
      data: {
        failedLoginCount: shouldLock ? 0 : failedCount,
        lockedUntil: shouldLock ? new Date(Date.now() + env.LOGIN_LOCKOUT_MINUTES * 60 * 1000) : null,
      },
    });
    await logAudit({
      actorUserId: user.id,
      action: "LOGIN_FAILED",
      ipAddress: input.ctx.ipAddress,
      userAgent: input.ctx.userAgent,
    });
    if (shouldLock) {
      await logSecurityEvent({
        eventType: "BRUTE_FORCE_SUSPECTED",
        severity: "HIGH",
        actorUserId: user.id,
        ipAddress: input.ctx.ipAddress,
        details: { failedCount },
      });
    }
    throw genericError();
  }

  if (user.status !== "ACTIVE") {
    throw AppError.forbidden("This account is not active. Contact an administrator.", "ACCOUNT_INACTIVE");
  }

  if (user.mfaEnabled) {
    // Caller (auth.controller) returns a short-lived MFA challenge token
    // instead of a full session — see verifyMfaAndIssueSession below.
    return { mfaRequired: true as const, userId: user.id };
  }

  await prisma.user.update({
    where: { id: user.id },
    data: { failedLoginCount: 0, lockedUntil: null, lastLoginAt: new Date(), lastLoginIp: input.ctx.ipAddress },
  });
  await logAudit({
    actorUserId: user.id,
    action: "LOGIN_SUCCESS",
    ipAddress: input.ctx.ipAddress,
    userAgent: input.ctx.userAgent,
  });

  const session = await issueSession(user.id, resolvedStudentId, input.ctx);
  return { mfaRequired: false as const, ...session };
}

export async function verifyMfaAndIssueSession(input: { userId: string; totpCode: string; ctx: RequestContext }) {
  const user = await prisma.user.findUnique({ where: { id: input.userId }, include: { student: true } });
  if (!user || !user.mfaEnabled || !user.mfaSecretEncrypted) {
    throw AppError.unauthorized("MFA is not set up for this account.", "MFA_NOT_CONFIGURED");
  }

  const secret = decryptSecret(user.mfaSecretEncrypted);
  const isValid = authenticator.check(input.totpCode, secret);
  if (!isValid) {
    await logSecurityEvent({
      eventType: "MFA_CHALLENGE_FAILED",
      severity: "MEDIUM",
      actorUserId: user.id,
      ipAddress: input.ctx.ipAddress,
    });
    throw AppError.unauthorized("Invalid authentication code.", "MFA_INVALID");
  }

  await prisma.user.update({
    where: { id: user.id },
    data: { lastLoginAt: new Date(), lastLoginIp: input.ctx.ipAddress, failedLoginCount: 0, lockedUntil: null },
  });
  await logAudit({ actorUserId: user.id, action: "LOGIN_SUCCESS_MFA", ipAddress: input.ctx.ipAddress });

  return issueSession(user.id, user.student?.id, input.ctx);
}

// ---------------------------------------------------------------------------
// Refresh token rotation — every refresh consumes the old token and issues a
// brand new one. If a refresh token is ever presented twice (already
// revoked), that's a strong signal of token theft: every session for the
// user is revoked defensively.
// ---------------------------------------------------------------------------
export async function refreshSession(input: { refreshToken: string; ctx: RequestContext }) {
  const hash = hashRefreshToken(input.refreshToken);
  const stored = await prisma.refreshToken.findUnique({ where: { tokenHash: hash } });

  if (!stored || stored.expiresAt < new Date()) {
    throw AppError.unauthorized("Session expired. Please log in again.", "REFRESH_INVALID");
  }

  if (stored.revokedAt) {
    await logSecurityEvent({
      eventType: "REUSED_REFRESH_TOKEN",
      severity: "CRITICAL",
      actorUserId: stored.userId,
      ipAddress: input.ctx.ipAddress,
      details: { refreshTokenId: stored.id },
    });
    await prisma.refreshToken.updateMany({
      where: { userId: stored.userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    throw AppError.unauthorized("Session invalidated for your security. Please log in again.", "TOKEN_REUSE_DETECTED");
  }

  await prisma.refreshToken.update({ where: { id: stored.id }, data: { revokedAt: new Date() } });

  const user = await prisma.user.findUnique({ where: { id: stored.userId }, include: { student: true } });
  if (!user || user.deletedAt || user.status !== "ACTIVE") {
    throw AppError.unauthorized("Session is no longer valid.", "SESSION_INVALID");
  }

  return issueSession(user.id, user.student?.id, input.ctx);
}

export async function revokeRefreshToken(refreshToken: string): Promise<void> {
  const hash = hashRefreshToken(refreshToken);
  await prisma.refreshToken.updateMany({
    where: { tokenHash: hash, revokedAt: null },
    data: { revokedAt: new Date() },
  });
}

export async function revokeAllSessions(userId: string): Promise<void> {
  await prisma.refreshToken.updateMany({ where: { userId, revokedAt: null }, data: { revokedAt: new Date() } });
}

// ---------------------------------------------------------------------------
// Password reset — single-use, short-lived, hashed-at-rest token. We never
// email a raw link with the token embedded in a way that ends up in server
// access logs unexpectedly, but the DB stores only the hash regardless.
// ---------------------------------------------------------------------------
export async function requestPasswordReset(email: string): Promise<string | null> {
  const user = await prisma.user.findUnique({ where: { email } });
  // Always behave the same whether or not the account exists — the
  // controller sends a generic "if that email exists..." response either way.
  if (!user) return null;

  const rawToken = crypto.randomBytes(32).toString("base64url");
  const tokenHash = crypto.createHash("sha256").update(rawToken).digest("hex");

  // Invalidate any earlier outstanding reset tokens for this user first —
  // only the most recently requested link should ever work.
  await prisma.$transaction([
    prisma.passwordResetToken.updateMany({
      where: { userId: user.id, usedAt: null },
      data: { usedAt: new Date() },
    }),
    prisma.passwordResetToken.create({
      data: { userId: user.id, tokenHash, expiresAt: new Date(Date.now() + 30 * 60 * 1000) },
    }),
  ]);

  return rawToken;
}

export async function resetPassword(rawToken: string, newPassword: string): Promise<void> {
  const strength = isPasswordStrongEnough(newPassword);
  if (!strength.ok) throw AppError.badRequest(strength.reason!, "WEAK_PASSWORD");

  const tokenHash = crypto.createHash("sha256").update(rawToken).digest("hex");
  const record = await prisma.passwordResetToken.findUnique({ where: { tokenHash } });
  if (!record || record.usedAt || record.expiresAt < new Date()) {
    throw AppError.badRequest("This reset link is invalid or has expired.", "RESET_TOKEN_INVALID");
  }

  const passwordHash = await hashPassword(newPassword);
  await prisma.$transaction([
    prisma.user.update({ where: { id: record.userId }, data: { passwordHash } }),
    prisma.passwordResetToken.update({ where: { id: record.id }, data: { usedAt: new Date() } }),
    prisma.refreshToken.updateMany({ where: { userId: record.userId, revokedAt: null }, data: { revokedAt: new Date() } }),
  ]);

  await logAudit({ actorUserId: record.userId, action: "PASSWORD_RESET" });
}

export { encryptSecret };
