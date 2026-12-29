import { createHash, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
export const token = () => randomBytes(32).toString('hex');
export const sha = (v: string) => createHash('sha256').update(v).digest('hex');
const derive = (p: string, salt: string) => scryptSync(p, salt, 32, { N: 16384, r: 8, p: 1 });
export const hashPassword = (p: string) => { const s = randomBytes(16).toString('hex'); return `${s}:${derive(p, s).toString('hex')}`; };
export const checkPassword = (p: string, stored: string) => { const [s, h] = stored.split(':'); return timingSafeEqual(derive(p, s), Buffer.from(h, 'hex')); };
