import { Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { z } from 'zod';
import { requireRole, type App, type User } from './auth';
import { APPROVERS, FIRST_STAGE, nextStatus } from './approvals';
import { paystack } from './paystack';
import { MAKE_CURRENT, SYNC } from './sql';

export const admin = new Hono<App>();
const deny = (message: string, status: 403 | 404 | 409 | 422 = 403): never => { throw new HTTPException(status, { message }); };
const log = (db: D1Database, u: User, action: string, target: string, detail?: unknown) =>
  db.prepare('INSERT INTO audit_logs(actor_id,action,target,detail) VALUES(?,?,?,?)').bind(u.id, action, target, detail ? JSON.stringify(detail) : null);
const id = z.coerce.number().int().positive();

admin.post('/academic-sessions', requireRole('SUPER_ADMIN', 'FACULTY_PRESIDENT'), async (c) => {
  const { label } = z.object({ label: z.string().regex(/^\d{4}\/\d{4}$/) }).parse(await c.req.json());
  return c.json(await c.env.DB.prepare('INSERT INTO academic_sessions(label) VALUES(?) RETURNING *').bind(label).first(), 201);
});
admin.patch('/academic-sessions/:id', requireRole('SUPER_ADMIN', 'FACULTY_PRESIDENT'), async (c) => {
  const sid = id.parse(c.req.param('id'));
  const { label } = z.object({ label: z.string().regex(/^\d{4}\/\d{4}$/) }).parse(await c.req.json());
  const db = c.env.DB;
  const clash = await db.prepare('SELECT id FROM academic_sessions WHERE label=? AND id<>?').bind(label, sid).first();
  if (clash) deny('Another session already uses that label', 409);
  const row = await db.prepare('UPDATE academic_sessions SET label=? WHERE id=? RETURNING id,label,is_current,promoted_at').bind(label, sid).first();
  if (!row) deny('Unknown session', 404);
  await log(db, c.get('user'), 'SESSION_EDITED', String(sid), { label }).run();
  return c.json(row);
});
admin.post('/academic-sessions/:id/current', requireRole('SUPER_ADMIN', 'FACULTY_PRESIDENT'), async (c) => {
  const sid = id.parse(c.req.param('id'));
  z.object({ confirm: z.literal(true) }).parse(await c.req.json());
  const s = await c.env.DB.prepare('SELECT promoted_at FROM academic_sessions WHERE id=?').bind(sid).first<{ promoted_at: string | null }>();
  if (!s) deny('Unknown session', 422);
  if (s!.promoted_at) deny('This session has already been used', 409); // no going back, no double promotion
  const db = c.env.DB;
  await db.batch([...MAKE_CURRENT.map((q) => db.prepare(q).bind(sid)), db.prepare(SYNC), log(db, c.get('user'), 'SESSION_CURRENT', String(sid))]);
  return c.body(null, 204);
});

admin.post('/payout-accounts', requireRole('TREASURER', 'FIN_SECRETARY'), async (c) => {
  const b = z.object({ label: z.string().min(3), bankCode: z.string().min(3), accountNumber: z.string().regex(/^\d{10}$/) }).parse(await c.req.json());
  const u = c.get('user');
  const found = await paystack<{ account_name: string }>(c.env.PAYSTACK_SECRET_KEY, `/bank/resolve?account_number=${b.accountNumber}&bank_code=${encodeURIComponent(b.bankCode)}`);
  const row = await c.env.DB.prepare('INSERT INTO payout_accounts(label,bank_code,account_number,account_name,department_id,status,proposed_by) VALUES(?,?,?,?,?,?,?) RETURNING *')
    .bind(b.label, b.bankCode, b.accountNumber, found.account_name, u.department_id, FIRST_STAGE, u.id).first();
  await log(c.env.DB, u, 'ACCOUNT_PROPOSED', b.label).run();
  return c.json(row, 201);
});

admin.post('/dues', requireRole('TREASURER', 'FIN_SECRETARY', 'SUPER_ADMIN'), async (c) => {
  const b = z.object({ name: z.string().min(3), amountKobo: z.number().int().min(10000), sessionId: id, accountId: id, departmentId: id.nullable().default(null),
    departmentIds: z.array(id).default([]), levels: z.array(z.enum(['100', '200', '300', '400', 'EXT'])).default([]), deadline: z.string().date().optional() }).parse(await c.req.json());
  const u = c.get('user'), db = c.env.DB;
  // One department ticked makes it departmental; two or more (or none) is faculty wide.
  const dept = u.department_id ?? b.departmentId ?? (b.departmentIds.length === 1 ? b.departmentIds[0] : null);
  const account = await db.prepare("SELECT department_id FROM payout_accounts WHERE id=? AND status='ACTIVE'").bind(b.accountId).first<{ department_id: number | null }>();
  if (!account || (account.department_id && account.department_id !== dept)) deny('Choose an active account that belongs to this due', 422);
  const due = await db.prepare('INSERT INTO dues(name,amount_kobo,deadline,session_id,account_id,department_id,status,proposed_by) VALUES(?,?,?,?,?,?,?,?) RETURNING id')
    .bind(b.name, b.amountKobo, b.deadline ?? null, b.sessionId, b.accountId, dept, FIRST_STAGE, u.id).first<{ id: number }>();
  await db.batch([
    ...(dept ? [dept] : b.departmentIds).map((d) => db.prepare('INSERT INTO due_departments VALUES(?,?)').bind(due!.id, d)),
    ...b.levels.map((l) => db.prepare('INSERT INTO due_levels VALUES(?,?)').bind(due!.id, l)),
    log(db, u, 'DUE_PROPOSED', String(due!.id), b)]);
  return c.json(due, 201);
});

// Another officer, then the presidents (see approvals.ts).
for (const [path, table] of [['dues', 'dues'], ['payout-accounts', 'payout_accounts']] as const)
  admin.post(`/${path}/:id/decision`, requireRole(...APPROVERS), async (c) => {
    const b = z.object({ approve: z.boolean(), reason: z.string().optional() }).parse(await c.req.json());
    if (!b.approve && !b.reason) deny('Give a reason for rejecting', 422);
    const u = c.get('user'), db = c.env.DB, rid = id.parse(c.req.param('id'));
    const row = await db.prepare(`SELECT * FROM ${table} WHERE id=?`).bind(rid).first<Record<string, any>>();
    const next = row ? nextStatus(row.status, u, row as { department_id: number | null; proposed_by: number }, b.approve) : null;
    if (!next) deny('Nothing here for you to approve');
    const stage = row!.status as string;
    if (next === 'ACTIVE' && table === 'payout_accounts') {
      const sub = await paystack<{ subaccount_code: string }>(c.env.PAYSTACK_SECRET_KEY, '/subaccount', { business_name: row!.label, settlement_bank: row!.bank_code, account_number: row!.account_number, percentage_charge: 0 });
      await db.prepare('UPDATE payout_accounts SET subaccount_code=? WHERE id=?').bind(sub.subaccount_code, rid).run();
    }
    await db.batch([
      db.prepare(`UPDATE ${table} SET status=? WHERE id=? AND status=?`).bind(next, rid, stage),
      db.prepare('INSERT INTO approvals(entity,entity_id,admin_id,decision,reason) VALUES(?,?,?,?,?)').bind(table, rid, u.id, next, b.reason ?? null),
      db.prepare(SYNC), log(db, u, 'DECISION', `${table}:${rid}`, b)]);
    return c.json({ status: next });
  });
