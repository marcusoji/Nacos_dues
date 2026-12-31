import { Hono, type Context, type MiddlewareHandler } from 'hono';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import { HTTPException } from 'hono/http-exception';
import { z } from 'zod';
import { checkPassword, hashPassword, sha, token } from './security';
import { SYNC } from './sql';
import { base32, matchStep, newSecret } from './totp';

export type User = { id: number; role: string; full_name: string; email: string; phone: string | null; matric: string | null; level: string | null; department_id: number | null; department_ids: number[]; password_hash: string; must_change_password: number; active: number; totp_secret: string | null; totp_pending: string | null; totp_last_step: number };
export const userDepartments = (u: Pick<User, 'department_id' | 'department_ids'>): number[] =>
  u.department_ids?.length ? u.department_ids : u.department_id === null ? [] : [u.department_id];
async function withDepartments(db: D1Database, user: User): Promise<User> {
  const { results } = await db.prepare('SELECT department_id FROM user_departments WHERE user_id=?').bind(user.id).all<{ department_id: number }>();
  return { ...user, department_ids: results.map((r) => r.department_id) };
}
export type App = { Bindings: { DB: D1Database; TELLERS: R2Bucket; APP_URL: string; MAIL_FROM: string; RESEND_API_KEY: string; PAYSTACK_SECRET_KEY: string; API_LIMIT?: { limit(o: { key: string }): Promise<{ success: boolean }> } }; Variables: { user: User } };
type C = Context<App>;
const fail = (status: 401 | 403 | 422 | 429, message: string): never => { throw new HTTPException(status, { message }); };
const publicUser = ({ password_hash, active, totp_secret, totp_pending, totp_last_step, ...u }: User) => ({ ...u, two_factor: !!totp_secret });
const secure = (c: C) => c.req.header('x-forwarded-proto') === 'https' || new URL(c.req.url).protocol === 'https:';

export const requireRole = (...roles: string[]): MiddlewareHandler<App> => async (c, next) => {
  const sid = getCookie(c, 'sid');
  const user = sid ? await c.env.DB.prepare('SELECT u.* FROM login_sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=? AND s.expires_at>? AND u.active=1').bind(sha(sid), Date.now()).first<User>() : null;
  if (!user) return fail(401, 'Please log in');
  if (roles.length && !roles.includes(user.role)) fail(403, 'Not allowed');
  if (user.must_change_password && !/\/auth\/(me|password|logout)$/.test(c.req.path)) fail(403, 'Change your temporary password first');
  c.set('user', await withDepartments(c.env.DB, user));
  await next();
};

async function start(c: C, user: User) {
  const t = token(), ttl = 8 * 3600;
  const scoped = await withDepartments(c.env.DB, user);
  await c.env.DB.prepare('INSERT INTO login_sessions VALUES(?,?,?)').bind(sha(t), scoped.id, Date.now() + ttl * 1000).run();
  setCookie(c, 'sid', t, { httpOnly: true, sameSite: 'Lax', secure: secure(c), path: '/', maxAge: ttl });
  return c.json({ user: publicUser(scoped) });
}

/** Counts this attempt and refuses it if over the limit. Call the result to forgive it (after a success). */
export async function throttle(c: C, event: string, identifier: string, max: number) {
  const ip = c.req.header('cf-connecting-ip') ?? 'local', db = c.env.DB;
  const row = await db.prepare('INSERT INTO security_events(event,identifier,ip,created_at) VALUES(?,?,?,?) RETURNING id').bind(event, identifier, ip, Date.now()).first<{ id: number }>();
  const forget = () => db.prepare('DELETE FROM security_events WHERE id=?').bind(row!.id).run();
  // Strict per person on one network; looser per person and per network, because a campus shares one IP address.
  const n = await db.prepare('SELECT COALESCE(SUM(identifier=?1 AND ip=?2),0) pair, COALESCE(SUM(identifier=?1),0) who, COALESCE(SUM(ip=?2),0) net FROM security_events WHERE event=?3 AND created_at>?4 AND (identifier=?1 OR ip=?2)')
    .bind(identifier, ip, event, Date.now() - 900_000).first<{ pair: number; who: number; net: number }>();
  if (n && (n.pair > max || n.who > max * 3 || n.net > max * 20)) { await forget(); fail(429, 'Too many attempts. Try again in 15 minutes'); }
  return forget;
}

const email = z.string().trim().toLowerCase().email();
const password = z.string().min(8).max(128);
export const auth = new Hono<App>();
const DECOY = `${'0'.repeat(32)}:${'0'.repeat(64)}`;

async function login(c: C, admin: boolean) {
  const b = z.object({ identifier: z.string().trim().min(1), password: z.string().max(128), code: z.string().trim().optional() }).parse(await c.req.json());
  const id = b.identifier.toLowerCase();
  const forgive = await throttle(c, 'LOGIN_FAILED', id, admin ? 5 : 10);
  const user = await c.env.DB.prepare(`SELECT * FROM users WHERE (lower(email)=?1 OR upper(matric)=?2) AND active=1 AND role ${admin ? '<>' : '='} 'STUDENT'`).bind(id, admin ? null : id.toUpperCase()).first<User>();
  const matches = checkPassword(b.password, user?.password_hash ?? DECOY);
  if (!user || !matches) return fail(401, 'Invalid login details');
  if (admin && user.totp_secret) {
    const step = matchStep(user.totp_secret, b.code ?? '', user.totp_last_step);
    if (step === null) return fail(401, 'Enter the 6 digit code from your authenticator app');
    await c.env.DB.prepare('UPDATE users SET totp_last_step=? WHERE id=?').bind(step, user.id).run();
  }
  await forgive();
  // Staff accounts keep one session: a new sign-in ends the others.
  if (admin) await c.env.DB.prepare('DELETE FROM login_sessions WHERE user_id=?').bind(user.id).run();
  return start(c, user);
}
const staffOnly = requireRole('SUPER_ADMIN', 'FACULTY_PRESIDENT', 'DEPT_PRESIDENT', 'TREASURER', 'FIN_SECRETARY', 'DEPT_ADVISOR', 'FACULTY_ADVISOR');
auth.post('/auth/two-factor/setup', staffOnly, async (c) => {
  const u = c.get('user');
  if (u.totp_secret) return fail(422, 'Two-factor is already on');
  const secret = newSecret();
  await c.env.DB.prepare('UPDATE users SET totp_pending=? WHERE id=?').bind(secret, u.id).run();
  return c.json({ key: base32(secret) });
});
auth.post('/auth/two-factor/confirm', staffOnly, async (c) => {
  const { code } = z.object({ code: z.string().trim() }).parse(await c.req.json());
  const u = c.get('user');
  await throttle(c, 'TWO_FACTOR_CONFIRM', String(u.id), 8);
  const step = u.totp_pending ? matchStep(u.totp_pending, code, 0) : null;
  if (step === null) return fail(422, 'That code is not right');
  await c.env.DB.prepare('UPDATE users SET totp_secret=totp_pending, totp_pending=NULL, totp_last_step=? WHERE id=?').bind(step, u.id).run();
  return c.body(null, 204);
});
auth.post('/auth/students/login', (c) => login(c, false));
auth.post('/auth/admins/login', (c) => login(c, true));

auth.post('/students/registration', async (c) => {
  const b = z.object({ fullName: z.string().trim().min(2), matricNo: z.string().trim().toUpperCase().optional(), department: z.string(),
    level: z.enum(['100 Level', '200 Level', '300 Level', '400 Level', '400++ (Finished 400)', 'Extension Student']), email, phone: z.string().trim().min(7), password, confirmPassword: z.string() })
    .parse(await c.req.json());
  const ip = c.req.header('cf-connecting-ip') ?? 'local';
  await throttle(c, 'REGISTRATION', ip, 100);
  if (b.password !== b.confirmPassword) fail(422, 'Passwords do not match');
  const graduate = b.level === '400++ (Finished 400)';
  const level = graduate ? '400' : b.level === 'Extension Student' ? 'EXT' : b.level.slice(0, 3);
  if (!b.matricNo && level !== '100') fail(422, graduate ? 'Matric number is required for 400++ students' : b.level === 'Extension Student' ? 'Matric number is required for extension students' : 'Matric number is required from 200 level');
  const dept = await c.env.DB.prepare('SELECT id FROM departments WHERE name=? AND active=1').bind(b.department).first<{ id: number }>();
  if (!dept) return fail(422, 'Unknown department');
  const previous = graduate ? await c.env.DB.prepare("SELECT id FROM academic_sessions WHERE is_current=0 AND label<(SELECT label FROM academic_sessions WHERE is_current=1) ORDER BY label DESC LIMIT 1").first<{ id: number }>() : null;
  if (graduate && !previous) return fail(422, 'A previous academic session is required for 400++ registration');
  const user = await c.env.DB.prepare("INSERT INTO users(role,full_name,email,phone,matric,level,department_id,password_hash) VALUES('STUDENT',?,?,?,?,?,?,?) RETURNING *")
    .bind(b.fullName, b.email, b.phone, b.matricNo || null, level, dept.id, hashPassword(b.password)).first<User>();
  await c.env.DB.batch([
    graduate
      ? c.env.DB.prepare('UPDATE users SET level_session_id=? WHERE id=?').bind(previous!.id, user!.id)
      : c.env.DB.prepare('UPDATE users SET level_session_id=(SELECT id FROM academic_sessions WHERE is_current=1) WHERE id=?').bind(user!.id),
    c.env.DB.prepare(SYNC),
  ]);
  return start(c, user!);
});

auth.get('/auth/me', requireRole(), (c) => c.json({ user: publicUser(c.get('user')) }));
auth.patch('/auth/me', staffOnly, async (c) => {
  const b = z.object({ fullName: z.string().trim().min(2).max(120), email, phone: z.string().trim().max(30).optional(), currentPassword: z.string().max(128).optional() }).strict().parse(await c.req.json());
  const u = c.get('user'), db = c.env.DB;
  if (b.email !== u.email) {
    const forgive = await throttle(c, 'PROFILE_EMAIL_CHECK', String(u.id), 5);
    if (!b.currentPassword || !checkPassword(b.currentPassword, u.password_hash)) fail(403, 'Enter your current password to change your email');
    await forgive();
    if (await db.prepare('SELECT 1 FROM users WHERE lower(email)=? AND id<>?').bind(b.email, u.id).first()) fail(422, 'That email is already in use');
  }
  const phone = b.phone?.trim() || null;
  const next = { ...u, full_name: b.fullName, email: b.email, phone };
  await db.batch([
    db.prepare('UPDATE users SET full_name=?,email=?,phone=? WHERE id=?').bind(next.full_name, next.email, phone, u.id),
    db.prepare('INSERT INTO audit_logs(actor_id,action,target,detail) VALUES(?,?,?,?)').bind(u.id, 'ADMIN_PROFILE_UPDATED', String(u.id), JSON.stringify({ fullName: next.full_name, email: next.email, phone }))]);
  return c.json({ user: publicUser(next) });
});
auth.post('/auth/logout', async (c) => {
  await c.env.DB.prepare('DELETE FROM login_sessions WHERE token_hash=?').bind(sha(getCookie(c, 'sid') ?? '')).run();
  deleteCookie(c, 'sid', { path: '/' });
  return c.body(null, 204);
});
auth.post('/auth/password', requireRole(), async (c) => {
  const b = z.object({ currentPassword: z.string().max(128), password }).parse(await c.req.json());
  const u = c.get('user');
  const forgive = await throttle(c, 'PASSWORD_CHECK', String(u.id), 5);
  if (!checkPassword(b.currentPassword, u.password_hash)) fail(422, 'Current password is wrong');
  await forgive();
  if (u.role !== 'STUDENT' && b.password.length < 12) fail(422, 'Staff passwords need at least 12 characters');
  if (b.password === b.currentPassword) fail(422, 'Choose a different password');
  await c.env.DB.batch([c.env.DB.prepare('UPDATE users SET password_hash=?, must_change_password=0 WHERE id=?').bind(hashPassword(b.password), u.id),
    c.env.DB.prepare('DELETE FROM login_sessions WHERE user_id=? AND token_hash<>?').bind(u.id, sha(getCookie(c, 'sid') ?? ''))]); // signs out other devices
  return c.body(null, 204);
});
// First-time matric entry needs no approval; later changes go through a PROFILE request.
auth.post('/students/me/matric', requireRole('STUDENT'), async (c) => {
  const { matricNo } = z.object({ matricNo: z.string().trim().toUpperCase().min(5) }).parse(await c.req.json());
  if (c.get('user').matric === matricNo) return c.body(null, 204);
  await throttle(c, 'MATRIC_ADD', String(c.get('user').id), 5);
  const r = await c.env.DB.prepare('UPDATE users SET matric=? WHERE id=? AND matric IS NULL').bind(matricNo, c.get('user').id).run();
  if (!r.meta.changes) fail(422, 'Changing a matric number needs admin approval');
  return c.body(null, 204);
});

auth.post('/auth/password-recovery', async (c) => {
  const b = z.object({ email }).parse(await c.req.json());
  if (!c.env.RESEND_API_KEY) return c.json({ message: 'Password reset email is not configured. Contact an administrator.' }, 503);
  await throttle(c, 'RESET_REQUEST', b.email, 3);
  const u = await c.env.DB.prepare('SELECT id FROM users WHERE lower(email)=? AND active=1').bind(b.email).first<{ id: number }>();
  if (u) {
    const t = token();
    await c.env.DB.prepare('DELETE FROM reset_tokens WHERE user_id=?').bind(u.id).run(); // only the newest link works
    await c.env.DB.prepare('INSERT INTO reset_tokens VALUES(?,?,?)').bind(sha(t), u.id, Date.now() + 1800_000).run();
    c.executionCtx.waitUntil(fetch('https://api.resend.com/emails', { method: 'POST', headers: { Authorization: `Bearer ${c.env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: c.env.MAIL_FROM, to: b.email, subject: 'Reset your NACOS Dues password', text: `Reset it within 30 minutes: ${c.env.APP_URL}/reset-password#${t}` }) })
      .then((r) => { if (!r.ok) console.error('Resend failed', r.status); }));
  }
  return c.body(null, 204); // same answer whether or not the email exists
});
auth.post('/auth/password-reset', async (c) => {
  const b = z.object({ token: z.string(), password }).parse(await c.req.json());
  await throttle(c, 'RESET_SUBMIT', c.req.header('cf-connecting-ip') ?? 'local', 10);
  const owner = await c.env.DB.prepare('SELECT u.role FROM reset_tokens t JOIN users u ON u.id=t.user_id WHERE t.token_hash=?').bind(sha(b.token)).first<{ role: string }>();
  if (owner && owner.role !== 'STUDENT' && b.password.length < 12) fail(422, 'Staff passwords need at least 12 characters');
  const row = await c.env.DB.prepare('DELETE FROM reset_tokens WHERE token_hash=? AND expires_at>? RETURNING user_id').bind(sha(b.token), Date.now()).first<{ user_id: number }>();
  if (!row) return fail(422, 'This link has expired');
  await c.env.DB.batch([
    c.env.DB.prepare('UPDATE users SET password_hash=?, must_change_password=0 WHERE id=?').bind(hashPassword(b.password), row.user_id),
    c.env.DB.prepare('DELETE FROM login_sessions WHERE user_id=?').bind(row.user_id)]);
  return c.body(null, 204);
});
