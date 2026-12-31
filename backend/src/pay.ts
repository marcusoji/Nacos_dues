import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { requireRole, throttle, userDepartments, type App } from './auth';
import { grossUp } from './fees';
import { accountingSessionForDate, today } from './accounting';
import { paystack } from './paystack';
import { GRADUATE_TO_EXT, REVERT_EXTENSION, SYNC } from './sql';

export const pay = new Hono<App>();
const deny = (message: string, status: 401 | 403 | 404 | 409 | 422 = 422): never => { throw new HTTPException(status, { message }); };

pay.get('/students/me/dues', requireRole('STUDENT'), async (c) => {
  const { results } = await c.env.DB.prepare(`SELECT o.id obligationId,
    COALESCE((SELECT t.legacy_due FROM teller_requests t WHERE t.obligation_id=o.id AND t.legacy=1 ORDER BY t.id DESC LIMIT 1),d.name) name,
    d.amount_kobo amountKobo,
    COALESCE((SELECT t.legacy_session FROM teller_requests t WHERE t.obligation_id=o.id AND t.legacy=1 ORDER BY t.id DESC LIMIT 1),s.label) session,o.requested,d.legacy,
    (SELECT p.reference FROM payments p WHERE p.obligation_id=o.id AND p.status='PENDING' ORDER BY p.id DESC LIMIT 1) pendingReference,
    EXISTS(SELECT 1 FROM payments p WHERE p.obligation_id=o.id AND p.status='SUCCESSFUL') paid,
    (SELECT r.code FROM receipts r JOIN payments p ON p.id=r.payment_id WHERE p.obligation_id=o.id AND p.status='SUCCESSFUL') receiptCode
    FROM obligations o JOIN dues d ON d.id=o.due_id JOIN academic_sessions s ON s.id=d.session_id WHERE o.user_id=? ORDER BY s.label,o.id`).bind(c.get('user').id).all();
  // Only a 400 level student whose level belongs to an earlier session may become an extension student.
  const ext = await c.env.DB.prepare("SELECT 1 FROM users WHERE id=? AND level='400' AND level_session_id<>(SELECT id FROM academic_sessions WHERE is_current=1)").bind(c.get('user').id).first();
  return c.json({ dues: results, canExtend: !!ext });
});
pay.post('/students/me/extension', requireRole('STUDENT'), async (c) => {
  const db = c.env.DB;
  if (c.get('user').level === 'EXT') return c.body(null, 204);
  const r = await db.prepare(GRADUATE_TO_EXT).bind(c.get('user').id).run();
  if (!r.meta.changes) deny('This is only for 400 level students after a new session starts');
  await db.prepare(SYNC).run();
  return c.body(null, 204);
});

pay.post('/payments', requireRole('STUDENT'), async (c) => {
  const { obligationId } = (await c.req.json()) as { obligationId: number };
  const u = c.get('user'), db = c.env.DB;
  if (u.level !== '100' && !u.matric) deny('Add your matric number before paying');
  await throttle(c, 'CHECKOUT', String(u.id), 15); // stops floods of pending payments
  const o = await db.prepare(`SELECT o.id,o.requested,d.amount_kobo,d.maintenance_override_kobo m,d.account_id,s.label,s.is_current,a.subaccount_code,d.legacy FROM obligations o
    JOIN dues d ON d.id=o.due_id JOIN academic_sessions s ON s.id=d.session_id JOIN payout_accounts a ON a.id=d.account_id
    WHERE o.id=? AND o.user_id=? AND a.status='ACTIVE' AND d.status='ACTIVE' AND NOT EXISTS(SELECT 1 FROM payments p WHERE p.obligation_id=o.id AND p.status='SUCCESSFUL')`).bind(Number(obligationId), u.id).first<Record<string, any>>();
  if (!o) return deny('This due is not available to pay', 404);
  if (o.legacy) deny('Use bank payment for an older-session receipt');
  if (await db.prepare("SELECT 1 FROM teller_requests WHERE obligation_id=? AND status='PENDING'").bind(o.id).first()) deny('A teller for this due is waiting for review', 409);
  if (await db.prepare("SELECT 1 FROM payments WHERE obligation_id=? AND status='PENDING'").bind(o.id).first()) deny('A payment for this due is already waiting for confirmation. Check it before starting another.', 409);
  if (!o.requested) {
    const older = await db.prepare(`SELECT 1 FROM obligations x JOIN dues d ON d.id=x.due_id JOIN academic_sessions s ON s.id=d.session_id
      WHERE x.user_id=? AND x.requested=0 AND s.label<? AND NOT EXISTS(SELECT 1 FROM payments p WHERE p.obligation_id=x.id AND p.status='SUCCESSFUL')`).bind(u.id, o.label).first();
    if (older) deny('Pay your older dues first', 409);
  }
  if (o.is_current) {
    const promoted = await db.prepare(GRADUATE_TO_EXT).bind(u.id).run();
    if (promoted.meta.changes) await db.prepare(SYNC).run();
  }
  const { results } = await db.prepare('SELECT key,value FROM settings').all<{ key: string; value: string }>();
  const set = Object.fromEntries(results.map((r) => [r.key, Number(r.value)]));
  const maintenance = o.m ?? set.maintenance_fee_kobo;
  const total = grossUp(o.amount_kobo + maintenance, { bps: set.paystack_bps, flat: set.paystack_flat_kobo, waiveBelow: set.paystack_waive_below_kobo, cap: set.paystack_cap_kobo });
  const reference = `NCS-${randomBytes(10).toString('hex')}`, openedOn = today(), openedSession = await accountingSessionForDate(db, openedOn);
  try {
    await db.prepare("INSERT INTO payments(reference,obligation_id,method,account_id,due_kobo,maintenance_kobo,fee_kobo,accounting_date,accounting_session_id) VALUES(?,?,'PAYSTACK',?,?,?,?,?,?)")
      .bind(reference, o.id, o.account_id, o.amount_kobo, maintenance, total - o.amount_kobo - maintenance, openedOn, openedSession).run();
  } catch (e) {
    if (String(e).includes('payments_pending_once')) deny('A payment for this due is already waiting for confirmation. Check it before starting another.', 409);
    if (String(e).includes('A teller for this due')) deny('A teller for this due is waiting for review.', 409);
    throw e;
  }
  const init = await paystack<{ authorization_url: string }>(c.env.PAYSTACK_SECRET_KEY, '/transaction/initialize', { email: u.email, amount: total, reference, currency: 'NGN',
    subaccount: o.subaccount_code, transaction_charge: total - o.amount_kobo, bearer: 'account', callback_url: `${c.env.APP_URL}/student/dashboard?reference=${reference}` });
  return c.json({ reference, url: init.authorization_url, dueKobo: o.amount_kobo, maintenanceKobo: maintenance, feeKobo: total - o.amount_kobo - maintenance, totalKobo: total });
});

/** The only place a payment becomes successful. Always asks Paystack; safe to repeat. */
export async function settle(env: App['Bindings'], reference: string) {
  const db = env.DB;
  const p = await db.prepare(`SELECT p.id,p.status,p.obligation_id,o.user_id,p.due_kobo,p.due_kobo+p.maintenance_kobo+p.fee_kobo total,u.full_name name,u.matric,dp.name department,d.name due,s.label session
    FROM payments p JOIN obligations o ON o.id=p.obligation_id JOIN users u ON u.id=o.user_id LEFT JOIN departments dp ON dp.id=u.department_id JOIN dues d ON d.id=o.due_id JOIN academic_sessions s ON s.id=d.session_id WHERE p.reference=?`).bind(reference).first<Record<string, any>>();
  if (!p) return 'UNKNOWN';
  if (p.status !== 'PENDING' && p.status !== 'FAILED') return p.status as string;
  const t = await paystack<{ status: string; amount: number; currency: string; paid_at?: string }>(env.PAYSTACK_SECRET_KEY, `/transaction/verify/${encodeURIComponent(reference)}`);
  if (t.status !== 'success') {
    if (t.status === 'failed' || t.status === 'abandoned') {
      await db.prepare("UPDATE payments SET status='FAILED' WHERE id=? AND status='PENDING'").bind(p.id).run();
      return 'FAILED';
    }
    return 'PENDING';
  }
  if (t.amount !== p.total || t.currency !== 'NGN') return 'PENDING';
  const paidDate = /^\d{4}-\d{2}-\d{2}/.test(t.paid_at ?? '') ? t.paid_at!.slice(0, 10) : today();
  const accountingSessionId = await accountingSessionForDate(db, paidDate);
  const snapshot = JSON.stringify({ name: p.name, matric: p.matric, department: p.department, due: p.due, session: p.session, amountKobo: p.due_kobo, paidAt: t.paid_at || new Date().toISOString() });
  try {
    await db.batch([
      db.prepare("UPDATE payments SET status='SUCCESSFUL', paid_at=CURRENT_TIMESTAMP, accounting_date=?, accounting_session_id=? WHERE id=?").bind(paidDate, accountingSessionId, p.id),
      db.prepare('INSERT OR IGNORE INTO receipts(code,payment_id,snapshot) VALUES(?,?,?)').bind(`NCS-${p.session.slice(2, 4)}-${randomBytes(5).toString('hex').toUpperCase()}`, p.id, snapshot),
      db.prepare(REVERT_EXTENSION).bind(p.user_id)]);
    return 'SUCCESSFUL';
  } catch (e) {
    if (String(e).includes('A teller for this due')) return 'PENDING';
    if (!String(e).includes('UNIQUE')) throw e;
    await db.prepare("UPDATE payments SET status='DUPLICATE' WHERE id=? AND status<>'SUCCESSFUL' AND EXISTS(SELECT 1 FROM payments WHERE obligation_id=? AND status='SUCCESSFUL')").bind(p.id, p.obligation_id).run();
    return 'DUPLICATE';
  }
}

pay.post('/payments/:reference/check', requireRole('STUDENT', 'SUPER_ADMIN', 'TREASURER', 'FIN_SECRETARY'), async (c) => {
  const u = c.get('user'), ref = c.req.param('reference');
  const row = await c.env.DB.prepare('SELECT o.user_id,x.department_id FROM payments p JOIN obligations o ON o.id=p.obligation_id JOIN users x ON x.id=o.user_id WHERE p.reference=?').bind(ref).first<{ user_id: number; department_id: number }>();
  if (!row || (u.role === 'STUDENT' && row.user_id !== u.id) || (u.role !== 'STUDENT' && userDepartments(u).length && !userDepartments(u).includes(row.department_id))) deny('Payment not found', 404);
  return c.json({ status: await settle(c.env, ref) });
});
// The student writes a letter; the account that received the money pays back the due amount only
// (Paystack and maintenance fees are not returned). This records that it was done. Refunding a
// successful payment also cancels its receipt and puts the due back into outstanding.
pay.post('/payments/:reference/refunded', requireRole('SUPER_ADMIN', 'TREASURER', 'FIN_SECRETARY'), async (c) => {
  const ref = c.req.param('reference'), u = c.get('user');
  const { letter } = (await c.req.json()) as { letter?: string };
  const note = letter?.trim();
  if (!note) return deny('Enter the reference or date of the student\'s letter');
  const payment = await c.env.DB.prepare(`SELECT p.status,p.obligation_id,p.due_kobo,p.teller_request_id,o.user_id,x.department_id
    FROM payments p JOIN obligations o ON o.id=p.obligation_id JOIN users x ON x.id=o.user_id WHERE p.reference=?`).bind(ref).first<{ status: string; obligation_id: number; due_kobo: number; teller_request_id: number | null; user_id: number; department_id: number }>();
  const mine = userDepartments(u);
  if (!payment) return deny('Payment not found', 404);
  if (mine.length && !mine.includes(payment.department_id)) return deny('Payment not found', 404);
  if (payment.status === 'REFUNDED') return c.body(null, 204);
  if (!['DUPLICATE', 'SUCCESSFUL'].includes(payment.status)) return deny('Only a successful or flagged second payment can be marked refunded');
  await c.env.DB.batch([
    c.env.DB.prepare("UPDATE payments SET status='REFUNDED' WHERE reference=? AND status IN('DUPLICATE','SUCCESSFUL')").bind(ref),
    c.env.DB.prepare('UPDATE receipts SET cancelled_at=CURRENT_TIMESTAMP WHERE payment_id=(SELECT id FROM payments WHERE reference=?)').bind(ref),
    c.env.DB.prepare("UPDATE teller_requests SET status='REJECTED', reason='The payment was refunded. Submit a new teller if the student pays again.' WHERE id=? AND status='APPROVED'").bind(payment.teller_request_id ?? -1),
    c.env.DB.prepare("INSERT INTO audit_logs(actor_id,action,target,detail) VALUES(?,?,?,?)").bind(u.id, 'REFUND_RECORDED', ref, JSON.stringify({ letter: note.slice(0, 200), refundKobo: payment.due_kobo, previousStatus: payment.status, tellerRequestId: payment.teller_request_id })),
  ]);
  return c.body(null, 204);
});
pay.post('/webhooks/paystack', async (c) => {
  const raw = await c.req.text();
  const want = Buffer.from(createHmac('sha512', c.env.PAYSTACK_SECRET_KEY).update(raw).digest('hex'));
  const got = Buffer.from(c.req.header('x-paystack-signature') ?? '');
  if (got.length !== want.length || !timingSafeEqual(got, want)) deny('Bad signature', 401);
  const event = JSON.parse(raw);
  if (event.event === 'charge.success') await settle(c.env, event.data.reference);
  return c.body(null, 200);
});
pay.post('/receipts/verification', async (c) => {
  const { code } = (await c.req.json()) as { code?: string };
  await throttle(c, 'RECEIPT_CHECK', c.req.header('cf-connecting-ip') ?? 'local', 30);
  const r = await c.env.DB.prepare('SELECT snapshot,cancelled_at FROM receipts WHERE code=?').bind(String(code ?? '').trim().toUpperCase()).first<{ snapshot: string; cancelled_at: string | null }>();
  return c.json(r ? { status: r.cancelled_at ? 'cancelled' : 'valid', receipt: r.cancelled_at ? null : JSON.parse(r.snapshot) } : { status: 'not_found' });
});
