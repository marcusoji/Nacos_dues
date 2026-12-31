import { Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { z } from 'zod';
import { requireRole, userDepartments, type App, type User } from './auth';
import { APPROVERS, initialStatus, nextStatus, targetDepartments } from './approvals';
import { paystack } from './paystack';
import { AUTO_CARRY_DEPARTMENTS, AUTO_CARRY_DUES, AUTO_CARRY_LEVELS, CARRY_FORWARD_CANDIDATES, CARRY_FORWARD_DEPARTMENTS, CARRY_FORWARD_DUE, CARRY_FORWARD_LEVELS, MAKE_CURRENT, PREVIOUS_SESSION_ROW, SYNC } from './sql';

export const admin = new Hono<App>();
const deny = (message: string, status: 403 | 404 | 409 | 422 = 403): never => { throw new HTTPException(status, { message }); };
const log = (db: D1Database, u: User, action: string, target: string, detail?: unknown) =>
  db.prepare('INSERT INTO audit_logs(actor_id,action,target,detail) VALUES(?,?,?,?)').bind(u.id, action, target, detail ? JSON.stringify(detail) : null);
const id = z.coerce.number().int().positive();
const isOfficer = (u: User) => u.role === 'TREASURER' || u.role === 'FIN_SECRETARY';
const strictScope = (u: User) => +isOfficer(u);

admin.post('/academic-sessions', requireRole('SUPER_ADMIN', 'FACULTY_PRESIDENT'), async (c) => {
  const { label } = z.object({ label: z.string().regex(/^\d{4}\/\d{4}$/) }).parse(await c.req.json());
  const db = c.env.DB, u = c.get('user');
  const current = await db.prepare('SELECT id,label FROM academic_sessions WHERE is_current=1').first<{ id: number; label: string }>();
  const created = await db.prepare('INSERT INTO academic_sessions(label) VALUES(?) RETURNING *').bind(label).first<{ id: number }>();
  if (created && current && label > current.label) {
    const done = await db.batch([
      db.prepare(AUTO_CARRY_DUES).bind(created.id, u.id, current.id),
      db.prepare(AUTO_CARRY_DEPARTMENTS).bind(created.id, current.id),
      db.prepare(AUTO_CARRY_LEVELS).bind(created.id, current.id),
    ]);
    if ((done[0]?.meta.changes ?? 0) > 0) await log(db, u, 'DUES_AUTO_CARRIED_FORWARD', String(created.id), { from: current.label, to: label }).run();
  }
  return c.json(created, 201);
});
admin.post('/academic-sessions/:id/edits', requireRole('SUPER_ADMIN', 'FACULTY_PRESIDENT'), async (c) => {
  const sid = id.parse(c.req.param('id'));
  const { label } = z.object({ label: z.string().regex(/^\d{4}\/\d{4}$/) }).parse(await c.req.json());
  const db = c.env.DB, u = c.get('user');
  const session = await db.prepare('SELECT id,label,is_current FROM academic_sessions WHERE id=?').bind(sid).first<{ id: number; label: string; is_current: number }>();
  if (!session) deny('Unknown session', 404);
  if (!session!.is_current) deny('Only the current session can be edited', 409);
  if (label === session!.label) deny('Enter a different label', 422);
  if (await db.prepare('SELECT id FROM academic_sessions WHERE label=? AND id<>?').bind(label, sid).first()) deny('Another session already uses that label', 409);
  if (await db.prepare("SELECT id FROM session_edits WHERE session_id=? AND status='PENDING_FACULTY'").bind(sid).first()) deny('An edit is already waiting for approval', 409);
  const status = u.role === 'FACULTY_PRESIDENT' ? 'APPROVED' : 'PENDING_FACULTY';
  const row = await db.prepare('INSERT INTO session_edits(session_id,previous_label,proposed_label,status,proposed_by,decided_by,decided_at) VALUES(?,?,?,?,?,?,CASE WHEN ?=? THEN CURRENT_TIMESTAMP END) RETURNING *')
    .bind(sid, session!.label, label, status, u.id, status === 'APPROVED' ? u.id : null, status, 'APPROVED').first();
  if (status === 'APPROVED') {
    await db.batch([
      db.prepare('UPDATE academic_sessions SET label=? WHERE id=? AND is_current=1').bind(label, sid),
      db.prepare('INSERT INTO approvals(entity,entity_id,admin_id,decision) VALUES(?,?,?,?)').bind('session_edits', row!.id, u.id, 'APPROVED'),
      db.prepare(SYNC), log(db, u, 'SESSION_EDIT_APPROVED', String(sid), { from: session!.label, to: label })]);
  } else {
    await log(db, u, 'SESSION_EDIT_PROPOSED', String(sid), { from: session!.label, to: label }).run();
  }
  return c.json(row, 201);
});
admin.post('/session-edits/:id/decision', requireRole('FACULTY_PRESIDENT'), async (c) => {
  const b = z.object({ approve: z.boolean(), reason: z.string().optional() }).parse(await c.req.json());
  if (!b.approve && !b.reason) deny('Give a reason for rejecting', 422);
  const eid = id.parse(c.req.param('id')), u = c.get('user'), db = c.env.DB;
  const edit = await db.prepare('SELECT e.*,s.label current_label,s.is_current FROM session_edits e JOIN academic_sessions s ON s.id=e.session_id WHERE e.id=?').bind(eid)
    .first<{ id: number; session_id: number; previous_label: string; proposed_label: string; status: string; proposed_by: number; current_label: string; is_current: number }>();
  if (!edit) return deny('Session edit not found', 404);
  const next = nextStatus(edit.status, u, { department_id: null, proposed_by: edit.proposed_by }, b.approve);
  if (!next) {
    const prior = await db.prepare('SELECT decision FROM approvals WHERE entity=? AND entity_id=? AND admin_id=? ORDER BY id DESC LIMIT 1').bind('session_edits', eid, u.id).first<{ decision: string }>();
    if (prior && (b.approve ? prior.decision !== 'REJECTED' : prior.decision === 'REJECTED')) return c.json({ status: edit.status });
    return deny('This session edit was already reviewed or is not yours to decide', 409);
  }
  const status = next === 'ACTIVE' ? 'APPROVED' : next!;
  if (status === 'APPROVED') {
    if (!edit!.is_current) deny('Only the current session can be edited', 409);
    if (await db.prepare('SELECT id FROM academic_sessions WHERE label=? AND id<>?').bind(edit!.proposed_label, edit!.session_id).first()) deny('Another session already uses that label', 409);
  }
  await db.batch([
    ...(status === 'APPROVED' ? [db.prepare('UPDATE academic_sessions SET label=? WHERE id=? AND is_current=1').bind(edit!.proposed_label, edit!.session_id)] : []),
    db.prepare("UPDATE session_edits SET status=?,decided_by=?,reason=?,decided_at=CURRENT_TIMESTAMP WHERE id=? AND status='PENDING_FACULTY'").bind(status, u.id, b.reason ?? null, eid),
    db.prepare('INSERT INTO approvals(entity,entity_id,admin_id,decision,reason) VALUES(?,?,?,?,?)').bind('session_edits', eid, u.id, status, b.reason ?? null),
    db.prepare(SYNC), log(db, u, 'SESSION_EDIT_DECISION', String(eid), b)]);
  return c.json({ status });
});
admin.post('/academic-sessions/:id/current', requireRole('SUPER_ADMIN', 'FACULTY_PRESIDENT'), async (c) => {
  const sid = id.parse(c.req.param('id'));
  z.object({ confirm: z.literal(true) }).parse(await c.req.json());
  const s = await c.env.DB.prepare('SELECT promoted_at FROM academic_sessions WHERE id=?').bind(sid).first<{ promoted_at: string | null }>();
  if (!s) deny('Unknown session', 422);
  if (s!.promoted_at) return c.body(null, 204); // already promoted; a repeated click is a no-op
  const db = c.env.DB;
  await db.batch([...MAKE_CURRENT.map((q) => db.prepare(q).bind(sid)), db.prepare(SYNC), log(db, c.get('user'), 'SESSION_CURRENT', String(sid))]);
  return c.body(null, 204);
});

admin.post('/payout-accounts', requireRole('TREASURER', 'FIN_SECRETARY'), async (c) => {
  const b = z.object({ label: z.string().min(3), bankCode: z.string().min(3), accountNumber: z.string().regex(/^\d{10}$/) }).parse(await c.req.json());
  const u = c.get('user');
  const found = await paystack<{ account_name: string }>(c.env.PAYSTACK_SECRET_KEY, `/bank/resolve?account_number=${b.accountNumber}&bank_code=${encodeURIComponent(b.bankCode)}`);
  const status = initialStatus(u, { department_id: u.department_id, proposed_by: u.id });
  const row = await c.env.DB.prepare('INSERT INTO payout_accounts(label,bank_code,account_number,account_name,department_id,status,proposed_by) VALUES(?,?,?,?,?,?,?) RETURNING *')
    .bind(b.label, b.bankCode, b.accountNumber, found.account_name, u.department_id, status, u.id).first();
  await log(c.env.DB, u, 'ACCOUNT_PROPOSED', b.label).run();
  return c.json(row, 201);
});

admin.post('/dues', requireRole('TREASURER', 'FIN_SECRETARY', 'SUPER_ADMIN'), async (c) => {
  const b = z.object({ name: z.string().min(3), amountKobo: z.number().int().min(10000), sessionId: id, accountId: id, departmentId: id.nullable().default(null),
    departmentIds: z.array(id).default([]), levels: z.array(z.enum(['100', '200', '300', '400', 'EXT'])).default([]), deadline: z.string().date().optional() }).parse(await c.req.json());
  const u = c.get('user'), db = c.env.DB;
  const allowed = userDepartments(u), officer = isOfficer(u);
  let selected = [...new Set(b.departmentIds.length ? b.departmentIds : (b.departmentId ? [b.departmentId] : []))];
  if (officer) {
    if (allowed.length) {
      if (selected.some((d) => !allowed.includes(d))) deny('Choose only the departments you handle', 403);
      if (!selected.length) selected = allowed;
    } else if (selected.length) deny('Faculty-wide officers propose faculty dues only', 403);
  }
  // One department is departmental; two or more are merged and still need departmental approval.
  const dept = selected.length === 1 ? selected[0] : null;
  const account = await db.prepare("SELECT department_id FROM payout_accounts WHERE id=? AND status='ACTIVE'").bind(b.accountId).first<{ department_id: number | null }>();
  const accountOk = !account ? false : officer
    ? (allowed.length ? account.department_id !== null && selected.includes(account.department_id) : account.department_id === null)
    : selected.length ? (account.department_id === null || selected.includes(account.department_id)) : account.department_id === null;
  if (!accountOk) deny('Choose an active account that belongs to this due', 422);
  const status = initialStatus(u, { department_id: dept, department_ids: selected, proposed_by: u.id });
  const due = await db.prepare('INSERT INTO dues(name,amount_kobo,deadline,session_id,account_id,department_id,status,proposed_by) VALUES(?,?,?,?,?,?,?,?) RETURNING id')
    .bind(b.name, b.amountKobo, b.deadline ?? null, b.sessionId, b.accountId, dept, status, u.id).first<{ id: number }>();
  await db.batch([
    ...selected.map((d) => db.prepare('INSERT INTO due_departments VALUES(?,?)').bind(due!.id, d)),
    ...b.levels.map((l) => db.prepare('INSERT INTO due_levels VALUES(?,?)').bind(due!.id, l)),
    ...(status === 'ACTIVE' ? [db.prepare(SYNC)] : []),
    log(db, u, 'DUE_PROPOSED', String(due!.id), { ...b, departmentIds: selected, status })]);
  return c.json(due, 201);
});

const carryForwardTarget = async (db: D1Database) => {
  const target = await db.prepare('SELECT id,label FROM academic_sessions WHERE is_current=1').first<{ id: number; label: string }>();
  const source = target ? await db.prepare(PREVIOUS_SESSION_ROW).first<{ id: number; label: string }>() : null;
  return { target, source };
};
admin.get('/dues/carry-forward', requireRole('TREASURER', 'FIN_SECRETARY', 'SUPER_ADMIN'), async (c) => {
  const db = c.env.DB, { target, source } = await carryForwardTarget(db);
  if (!target || !source) return c.json({ from: source, to: target, dues: [] });
  const { results } = await db.prepare(CARRY_FORWARD_CANDIDATES).bind(source.id, target.id, userDepartments(c.get('user')).join(','), strictScope(c.get('user'))).all();
  return c.json({ from: source, to: target, dues: results });
});
// Copy selected dues from the previous session into the current one as pending proposals.
admin.post('/dues/carry-forward', requireRole('TREASURER', 'FIN_SECRETARY', 'SUPER_ADMIN'), async (c) => {
  const b = z.object({ dueIds: z.array(id).min(1).max(200) }).parse(await c.req.json());
  const db = c.env.DB, u = c.get('user'), { target, source } = await carryForwardTarget(db);
  if (!target) return deny('Make a session current first', 409);
  if (!source) return deny('There is no previous session to carry dues from', 409);
  const { results } = await db.prepare(CARRY_FORWARD_CANDIDATES).bind(source.id, target.id, userDepartments(u).join(','), strictScope(u)).all<{ id: number }>();
  const available = new Set(results.map((d) => d.id));
  const selected = [...new Set(b.dueIds)];
  if (selected.some((dueId) => !available.has(dueId))) deny('Some selected dues are no longer available to carry forward', 409);
  const work = selected.flatMap((dueId) => [
    db.prepare(CARRY_FORWARD_DUE).bind(target.id, u.id, dueId, source.id, target.id),
    db.prepare(CARRY_FORWARD_DEPARTMENTS).bind(target.id, dueId, source.id),
    db.prepare(CARRY_FORWARD_LEVELS).bind(target.id, dueId, source.id),
  ]);
  work.push(log(db, u, 'DUES_CARRIED_FORWARD', String(target.id), { from: source.label, to: target.label, dueIds: selected }));
  const done = await db.batch(work);
  const carried = selected.filter((_, i) => (done[i * 3]?.meta.changes ?? 0) > 0).length;
  return c.json({ carried }, 201);
});

// Departmental items go to the departmental president first, then the faculty president (see approvals.ts).
for (const [path, table] of [['dues', 'dues'], ['payout-accounts', 'payout_accounts']] as const)
  admin.post(`/${path}/:id/decision`, requireRole(...APPROVERS), async (c) => {
    const b = z.object({ approve: z.boolean(), reason: z.string().optional() }).parse(await c.req.json());
    if (!b.approve && !b.reason) deny('Give a reason for rejecting', 422);
    const u = c.get('user'), db = c.env.DB, rid = id.parse(c.req.param('id'));
    const row = await db.prepare(`SELECT * FROM ${table} WHERE id=?`).bind(rid).first<Record<string, any>>();
    if (!row) return deny('Item not found', 404);
    const deptIds = row && table === 'dues'
      ? targetDepartments({ department_id: row.department_id, department_ids: (await db.prepare('SELECT department_id FROM due_departments WHERE due_id=?').bind(rid).all<{ department_id: number }>()).results.map((d) => d.department_id) })
      : row?.department_id ? [row.department_id] : [];
    const next = row ? nextStatus(row.status, u, { department_id: row.department_id, department_ids: deptIds, proposed_by: row.proposed_by }, b.approve) : null;
    if (!next) {
      const prior = await db.prepare('SELECT decision FROM approvals WHERE entity=? AND entity_id=? AND admin_id=? ORDER BY id DESC LIMIT 1').bind(table, rid, u.id).first<{ decision: string }>();
      if (prior && (b.approve ? prior.decision !== 'REJECTED' : prior.decision === 'REJECTED')) return c.json({ status: row!.status });
      return deny('This item was already reviewed or is not yours to decide', 409);
    }
    const stage = row!.status as string;
    if (next === 'ACTIVE' && table === 'payout_accounts') {
      const sub = await paystack<{ subaccount_code: string }>(c.env.PAYSTACK_SECRET_KEY, '/subaccount', { business_name: row!.label, settlement_bank: row!.bank_code, account_number: row!.account_number, percentage_charge: 0 });
      await db.prepare('UPDATE payout_accounts SET subaccount_code=? WHERE id=?').bind(sub.subaccount_code, rid).run();
    }
    if (next === 'ACTIVE' && table === 'dues') {
      const account = await db.prepare("SELECT 1 FROM payout_accounts WHERE id=? AND status='ACTIVE'").bind(row!.account_id).first();
      if (!account) return deny('The payout account for this due is no longer active. Move the due to another account before approving.', 409);
    }
    await db.batch([
      db.prepare(`UPDATE ${table} SET status=? WHERE id=? AND status=?`).bind(next, rid, stage),
      db.prepare('INSERT INTO approvals(entity,entity_id,admin_id,decision,reason) VALUES(?,?,?,?,?)').bind(table, rid, u.id, next, b.reason ?? null),
      db.prepare(SYNC), log(db, u, 'DECISION', `${table}:${rid}`, b)]);
    return c.json({ status: next });
  });
