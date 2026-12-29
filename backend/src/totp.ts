import { createHmac, randomBytes } from 'node:crypto';
// Standard authenticator-app codes (RFC 6238, SHA-1, 30 seconds). The secret is stored as hex and shown as base32.
export const newSecret = () => randomBytes(20).toString('hex');
export const base32 = (hex: string) => [...Buffer.from(hex, 'hex')].map((b) => b.toString(2).padStart(8, '0')).join('').match(/.{1,5}/g)!.map((g) => 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'[parseInt(g.padEnd(5, '0'), 2)]).join('');
export function codeAt(hex: string, step: number) {
  const counter = Buffer.alloc(8); counter.writeBigUInt64BE(BigInt(step));
  const h = createHmac('sha1', Buffer.from(hex, 'hex')).update(counter).digest();
  return String((h.readUInt32BE(h[h.length - 1] & 15) & 0x7fffffff) % 1_000_000).padStart(6, '0');
}
/** The matching time step, or null. A step can only be used once. */
export function matchStep(hex: string, code: string, lastStep: number, now = Date.now()) {
  const current = Math.floor(now / 30000);
  return [current - 1, current, current + 1].find((s) => s > lastStep && codeAt(hex, s) === code) ?? null;
}
