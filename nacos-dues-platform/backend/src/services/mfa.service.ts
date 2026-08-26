import crypto from "node:crypto";
import { authenticator } from "otplib";
import QRCode from "qrcode";
import { env } from "../config/env";
import { prisma } from "../config/prisma";
import { AppError } from "../utils/AppError";
import { logAudit } from "./audit.service";

// TOTP secrets are encrypted at rest with AES-256-GCM using a key that lives
// only in the environment (MFA_ENCRYPTION_KEY), never in the database. A
// database leak alone does not expose usable MFA secrets.
const ALGO = "aes-256-gcm";

function getKey(): Buffer {
  // AES-256-GCM requires an exact 32-byte key. Hashing the configured
  // secret (rather than the previous padEnd(32).slice(0,32) approach)
  // guarantees exactly 32 bytes for ANY input — including the 64-character
  // hex string README.md actually instructs admins to generate
  // (`crypto.randomBytes(32).toString('hex')`), which a naive
  // character-count truncation would have silently cut down to 32
  // *characters* (only 16 of the original 32 random bytes' worth of hex,
  // then re-encoded as raw text) rather than 32 bytes — quietly using far
  // less entropy than intended. Hashing also can't crash on non-ASCII
  // input the way Buffer.from(shortString, "utf8") could produce a
  // wrong-length buffer for multi-byte characters.
  return crypto.createHash("sha256").update(env.MFA_ENCRYPTION_KEY, "utf8").digest();
}

export function encryptSecret(plain: string): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv(ALGO, getKey(), iv);
  const encrypted = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return [iv.toString("hex"), authTag.toString("hex"), encrypted.toString("hex")].join(":");
}

export function decryptSecret(payload: string): string {
  const [ivHex, authTagHex, dataHex] = payload.split(":");
  const decipher = crypto.createDecipheriv(ALGO, getKey(), Buffer.from(ivHex, "hex"));
  decipher.setAuthTag(Buffer.from(authTagHex, "hex"));
  const decrypted = Buffer.concat([decipher.update(Buffer.from(dataHex, "hex")), decipher.final()]);
  return decrypted.toString("utf8");
}

/** Step 1 of enabling MFA: generate a secret + QR code, but do NOT enable it
 * yet. MFA only becomes active once the user proves they can generate a
 * valid code from it (confirmMfaEnrollment) — otherwise a user could lock
 * themselves out with a secret they never actually saved. */
export async function startMfaEnrollment(userId: string, email: string) {
  const secret = authenticator.generateSecret();
  const otpauth = authenticator.keyuri(email, env.ORG_NAME, secret);
  const qrDataUrl = await QRCode.toDataURL(otpauth);

  // Stored encrypted but unconfirmed — a real "enable" write only happens
  // in confirmMfaEnrollment.
  await prisma.user.update({
    where: { id: userId },
    data: { mfaSecretEncrypted: encryptSecret(secret), mfaEnabled: false },
  });

  return { qrDataUrl, secret };
}

export async function confirmMfaEnrollment(userId: string, totpCode: string): Promise<void> {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user?.mfaSecretEncrypted) {
    throw AppError.badRequest("Start MFA enrollment first.", "MFA_NOT_STARTED");
  }
  const secret = decryptSecret(user.mfaSecretEncrypted);
  const valid = authenticator.check(totpCode, secret);
  if (!valid) throw AppError.badRequest("That code didn't match. Please try again.", "MFA_CODE_INVALID");

  await prisma.user.update({ where: { id: userId }, data: { mfaEnabled: true } });
  await logAudit({ actorUserId: userId, action: "MFA_ENABLED" });
}

export async function disableMfa(userId: string, actorUserId: string): Promise<void> {
  await prisma.user.update({ where: { id: userId }, data: { mfaEnabled: false, mfaSecretEncrypted: null } });
  await logAudit({ actorUserId, action: "MFA_DISABLED", entityType: "User", entityId: userId });
}
