import jwt from "jsonwebtoken";
import crypto from "node:crypto";
import { env } from "../config/env";

export interface AccessTokenPayload {
  sub: string; // user id
  studentId?: string;
  roles: string[];
  permissions: string[];
  /** Admin data scope — see utils/scope.ts. Absent/ALL for students. */
  scopeType?: "ALL" | "FACULTY" | "DEPARTMENT";
  scopeFacultyId?: string | null;
  scopeDepartmentId?: string | null;
  type: "access";
}

export function signAccessToken(payload: Omit<AccessTokenPayload, "type">): string {
  return jwt.sign({ ...payload, type: "access" }, env.ACCESS_TOKEN_SECRET, {
    expiresIn: env.ACCESS_TOKEN_TTL as jwt.SignOptions["expiresIn"],
    issuer: "nacos-dues-api",
  });
}

export function verifyAccessToken(token: string): AccessTokenPayload {
  return jwt.verify(token, env.ACCESS_TOKEN_SECRET, {
    issuer: "nacos-dues-api",
  }) as AccessTokenPayload;
}

/**
 * Refresh tokens are opaque random strings, NOT JWTs. We store only a
 * SHA-256 hash of the token server-side (refresh_tokens.token_hash), so a
 * database leak alone can never be replayed as a live session — the same
 * principle as password hashing, applied to session tokens.
 */
export function generateRefreshToken(): { token: string; hash: string } {
  const token = crypto.randomBytes(48).toString("base64url");
  const hash = crypto.createHash("sha256").update(token).digest("hex");
  return { token, hash };
}

export function hashRefreshToken(token: string): string {
  return crypto.createHash("sha256").update(token).digest("hex");
}

export function refreshTokenExpiryDate(): Date {
  const days = parseInt(env.REFRESH_TOKEN_TTL.replace(/[^0-9]/g, ""), 10) || 30;
  return new Date(Date.now() + days * 24 * 60 * 60 * 1000);
}
