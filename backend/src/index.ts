import { Hono, type Context } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { csrf } from 'hono/csrf';
import { HTTPException } from 'hono/http-exception';
import { secureHeaders } from 'hono/secure-headers';
import { ZodError } from 'zod';
import { admin } from './admin';
import { auth, type App } from './auth';
import { pay, settle } from './pay';
import { paystack } from './paystack';
import { manage } from './manage';
import { notifications } from './notifications';
import { requests } from './requests';
import { tellers } from './tellers';

const app = new Hono<App>().basePath('/api/v1');
const originAllowed = (origin: string | undefined, c: Context<App>) => {
  if (!origin) return true;
  try {
    if (origin === new URL(c.req.url).origin || origin === c.env.APP_URL) return true;
    const host = new URL(origin).hostname.toLowerCase();
    return [c.req.header('host'), c.req.header('x-forwarded-host')].some((h) => h?.split(':')[0].toLowerCase() === host);
  } catch { return false; }
};
app.use(async (c, next) => {
  const key = c.req.header('cf-connecting-ip') ?? 'local';
  if (c.env.API_LIMIT && !c.req.path.endsWith('/webhooks/paystack') && !(await c.env.API_LIMIT.limit({ key })).success) return c.json({ message: 'Too many requests. Slow down and try again' }, 429);
  await next();
});
app.use(secureHeaders(), csrf({ origin: originAllowed }));
// Hono's csrf middleware only inspects form content types. Writes are JSON-only,
// so check Origin on every write as a second line of defence.
app.use(async (c, next) => {
  if (!['GET', 'HEAD', 'OPTIONS'].includes(c.req.method) && !originAllowed(c.req.header('origin'), c)) return c.json({ message: 'Forbidden' }, 403);
  await next();
});
// Authenticated responses can contain student and payment data; never let a browser or proxy reuse them.
app.use(async (c, next) => { await next(); c.header('Cache-Control', 'no-store'); c.header('X-Robots-Tag', 'noindex'); });
app.use(bodyLimit({ maxSize: 100 * 1024, onError: (c) => c.json({ message: 'Request too large' }, 413) }));
app.use(async (c, next) => { // JSON only for writes: blocks cross-site form posts
  if (!['GET', 'HEAD'].includes(c.req.method) && !c.req.path.endsWith('/logout') && !c.req.header('content-type')?.startsWith('application/json')) return c.json({ message: 'JSON required' }, 415);
  await next();
});
app.route('/', auth);
app.route('/', admin);
app.route('/', pay);
app.route('/', tellers);
app.route('/', requests);
app.route('/', manage);
app.route('/', notifications);
app.notFound((c) => c.json({ message: 'Not found' }, 404));
app.onError((err, c) => {
  if (err instanceof ZodError) return c.json({ message: 'Check the details you entered', fields: err.flatten().fieldErrors }, 422);
  if (err instanceof HTTPException) return c.json({ message: err.message }, err.status);
  if (err.message.includes('UNIQUE')) return c.json({ message: 'That email or matric number is already registered' }, 409);
  console.error(err);
  return c.json({ message: 'Something went wrong' }, 500);
});
/** Marks anything Paystack shows as paid, and records what still does not match. */
async function reconcileYesterday(env: App['Bindings']) {
  const day = new Date(Date.now() - 864e5).toISOString().slice(0, 10);
  const unmatched: string[] = [];
  const seen = new Set<string>();
  const before = new Date(Date.now() - 2 * 864e5).toISOString().slice(0, 10);
  for (let page = 1; page <= 20; page++) {
    const list = await paystack<{ reference: string }[]>(env.PAYSTACK_SECRET_KEY, `/transaction?status=success&perPage=100&page=${page}&from=${before}T00:00:00Z&to=${day}T23:59:59Z`);
    for (const t of list) {
      seen.add(t.reference);
      if ((await settle(env, t.reference).catch(() => 'ERROR')) !== 'SUCCESSFUL') unmatched.push(t.reference);
    }
    if (list.length < 100) break;
  }
  // The other direction: marked paid here yesterday but not in Paystack's list.
  const { results } = await env.DB.prepare("SELECT reference FROM payments WHERE method='PAYSTACK' AND status='SUCCESSFUL' AND date(paid_at)=?").bind(day).all<{ reference: string }>();
  unmatched.push(...results.filter((r) => !seen.has(r.reference)).map((r) => r.reference));
  if (unmatched.length) await env.DB.prepare("INSERT INTO audit_logs(action,target,detail) VALUES('RECONCILIATION_MISMATCH',?,?)").bind(day, JSON.stringify(unmatched)).run();
}

export default {
  fetch: app.fetch,
  // Catches missed webhooks.
  async scheduled(e: ScheduledController, env: App['Bindings']) {
    if (e.cron === '0 1 * * *') {
      await env.DB.batch([env.DB.prepare('DELETE FROM login_sessions WHERE expires_at<?').bind(Date.now()), env.DB.prepare('DELETE FROM reset_tokens WHERE expires_at<?').bind(Date.now()),
        env.DB.prepare('DELETE FROM security_events WHERE created_at<?').bind(Date.now() - 90 * 864e5),
        env.DB.prepare("DELETE FROM notification_reads WHERE read_at<datetime('now','-90 days')")]);
      return reconcileYesterday(env);
    }
    const { results } = await env.DB.prepare("SELECT reference FROM payments WHERE status='PENDING' AND created_at>datetime('now','-2 days') ORDER BY RANDOM() LIMIT 40").all<{ reference: string }>();
    for (const r of results) await settle(env, r.reference).catch((e) => console.error(r.reference, e));
  },
};
