import { randomBytes } from 'node:crypto';
import { Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { z } from 'zod';
import { requireRole, throttle, userDepartments, type App } from './auth';
import { today } from './accounting';
import { APPROVE_TELLER, GRADUATE_TO_EXT, OLD_DUES, SYNC } from './sql';
import { sentenceCase } from './text';

export const tellers = new Hono<App>();
const deny = (message: string, status: 404 | 409 | 422 = 422): never => { throw new HTTPException(status, { message }); };
const officer = requireRole('TREASURER', 'FIN_SECRETARY');
const imageType = (b: Buffer) => b.subarray(0, 3).toString('hex') === 'ffd8ff' ? 'image/jpeg' : b.subarray(0, 4).toString() === 'RIFF' && b.subarray(8, 12).toString() === 'WEBP' ? 'image/webp' : null;

tellers.post('/teller-requests', requireRole('STUDENT'), async (c) => {
  const b = z.object({ obligationId: z.number().int().positive().optional(), dueId: z.number().int().positive().optional(), bank: z.string().trim().toUpperCase().min(2), tellerNumber: z.string().trim().toUpperCase().min(3),
    paidOn: z.string().date(), amountKobo: z.number().int().positive(), photoBase64: z.string().max(42000), notes: z.string().max(500).optional() })
    .refine((v) => !!v.obligationId !== !!v.dueId, { message: 'Choose one due to pay' }).parse(await c.req.json());
  const u = c.get('user'), db = c.env.DB;
  if (u.level !== '100' && !u.matric) deny('Add your matric number first');
  if (b.paidOn > today()) deny('The date paid cannot be in the future');
  await throttle(c, 'TELLER_UPLOAD', String(u.id), 10);
  let obligationId = b.obligationId;
  if (b.dueId) {
    // An earlier-session due has no obligation until the student asks to pay it.
    if (!(await db.prepare(`${OLD_DUES} AND d.id=?3`).bind(u.department_id, u.id, b.dueId).first())) deny('That earlier-session due is not available to you', 409);
    await db.prepare('INSERT OR IGNORE INTO obligations(user_id,due_id,level,requested) SELECT id,?,level,1 FROM users WHERE id=?').bind(b.dueId, u.id).run();
    obligationId = (await db.prepare('SELECT id FROM obligations WHERE user_id=? AND due_id=?').bind(u.id, b.dueId).first<{ id: number }>())!.id;
  }
  if (await db.prepare("SELECT 1 FROM payments WHERE obligation_id=? AND status='PENDING'").bind(obligationId!).first()) deny('A payment for this due is waiting for confirmation. Check it before sending a teller.', 409);
  const o = await db.prepare(`SELECT d.amount_kobo,s.is_current,s.label,o.requested,d.legacy FROM obligations o JOIN dues d ON d.id=o.due_id JOIN academic_sessions s ON s.id=d.session_id WHERE o.id=? AND o.user_id=?
    AND d.status='ACTIVE'
    AND NOT EXISTS(SELECT 1 FROM payments p WHERE p.obligation_id=o.id AND p.status='SUCCESSFUL')
    AND NOT EXISTS(SELECT 1 FROM teller_requests t WHERE t.obligation_id=o.id AND t.status='PENDING')`).bind(obligationId!, u.id).first<{ amount_kobo: number; is_current: number; label: string; requested: number; legacy: number }>();
  if (!o) return deny('This due cannot take a teller now', 409);
  if (o.legacy) deny('This internal receipt record cannot take another teller', 409);
  if (!o.requested) {
    const older = await db.prepare(`SELECT 1 FROM obligations x JOIN dues d ON d.id=x.due_id JOIN academic_sessions s ON s.id=d.session_id
      WHERE x.user_id=? AND x.requested=0 AND s.label<? AND NOT EXISTS(SELECT 1 FROM payments p WHERE p.obligation_id=x.id AND p.status='SUCCESSFUL')`).bind(u.id, o.label).first();
    if (older) deny('Pay your older dues first', 409);
  }
  const priorLegacy = await db.prepare('SELECT legacy_session,legacy_due FROM teller_requests WHERE obligation_id=? AND legacy=1 ORDER BY id DESC LIMIT 1').bind(obligationId!).first<{ legacy_session: string; legacy_due: string }>();
  if (b.amountKobo !== o.amount_kobo) deny('The teller amount must match the due amount exactly');
  const photo = Buffer.from(b.photoBase64, 'base64');
  const type = imageType(photo);
  if (!type || photo.length > 30 * 1024) deny('Upload a JPEG or WebP photo of 30KB or less');
  const key = `teller/${randomBytes(16).toString('hex')}`;
  await c.env.TELLERS.put(key, photo, { httpMetadata: { contentType: type! } });
  try {
    const row = await db.prepare('INSERT INTO teller_requests(obligation_id,bank,teller_number,paid_on,amount_kobo,photo_key,notes,legacy,legacy_session,legacy_due) VALUES(?,?,?,?,?,?,?,?,?,?) RETURNING id,status')
      .bind(obligationId!, b.bank, b.tellerNumber, b.paidOn, b.amountKobo, key, b.notes || null, priorLegacy ? 1 : 0, priorLegacy?.legacy_session ?? null, priorLegacy?.legacy_due ?? null).first();
    if (o.is_current && !o.legacy) {
      const promoted = await db.prepare(GRADUATE_TO_EXT).bind(u.id).run();
      if (promoted.meta.changes) await db.prepare(SYNC).run();
    }
    return c.json(row, 201);
  } catch (e) {
    await c.env.TELLERS.delete(key);
    if (String(e).includes('A payment for this due')) return deny('A payment for this due is waiting for confirmation. Check it before sending a teller.', 409);
    if (String(e).includes('This due is already paid')) return deny('This due is already paid.', 409);
    if (String(e).includes('teller_pending_once')) return deny('A teller for this due is already waiting for review', 409);
    if (String(e).includes('UNIQUE')) return deny('This teller number has already been used', 409);
    throw e;
  }
});

// A receipt for a session that predates the system. The hidden due lives in the current session, but the receipt and the cash session follow the paid date.
tellers.post('/teller-requests/legacy', requireRole('STUDENT'), async (c) => {
  const b = z.object({ session: z.string().trim().regex(/^\d{4}\/\d{4}$/).refine((v) => { const [a, b] = v.split('/').map(Number); return b === a + 1; }, 'Use a session like 2024/2025'), due: z.string().trim().min(3).max(120).transform(sentenceCase), bank: z.string().trim().toUpperCase().min(2), tellerNumber: z.string().trim().toUpperCase().min(3),
    paidOn: z.string().date(), amountKobo: z.number().int().positive(), photoBase64: z.string().max(42000), notes: z.string().max(500).optional() }).parse(await c.req.json());
  const u = c.get('user'), db = c.env.DB;
  if (u.level !== '100' && !u.matric) deny('Add your matric number first');
  if (b.paidOn > today()) deny('The date paid cannot be in the future');
  const current = await db.prepare('SELECT id,label FROM academic_sessions WHERE is_current=1').first<{ id: number; label: string }>();
  if (!current) return deny('No current session is set', 409);
  if (b.session >= current.label) deny('Choose a session before the current one');
  if (await db.prepare('SELECT 1 FROM academic_sessions WHERE label=?').bind(b.session).first()) deny('That session is already in Academic Sessions. Choose the earlier-session due instead.', 409);
  if (await db.prepare(`SELECT 1 FROM teller_requests t JOIN obligations o ON o.id=t.obligation_id
    WHERE o.user_id=? AND t.legacy=1 AND t.legacy_session=? AND lower(t.legacy_due)=lower(?) AND t.status IN ('PENDING','APPROVED')`)
    .bind(u.id, b.session, b.due).first()) deny('A legacy receipt for this session and due is already waiting or approved.', 409);
  await throttle(c, 'TELLER_UPLOAD', String(u.id), 10);
  const photo = Buffer.from(b.photoBase64, 'base64');
  const type = imageType(photo);
  if (!type || photo.length > 30 * 1024) deny('Upload a JPEG or WebP photo of 30KB or less');
  const account = await db.prepare("SELECT id FROM payout_accounts WHERE status='ACTIVE' AND (department_id IS NULL OR department_id=?) ORDER BY department_id IS NULL, id LIMIT 1").bind(u.department_id).first<{ id: number }>();
  if (!account) return deny('No active payout account is available for this receipt', 409);
  const key = `teller/${randomBytes(16).toString('hex')}`;
  await c.env.TELLERS.put(key, photo, { httpMetadata: { contentType: type! } });
  let dueId: number | undefined;
  try {
    const due = await db.prepare("INSERT INTO dues(name,amount_kobo,session_id,account_id,department_id,status,proposed_by,legacy) VALUES(?,?,?,?,?,'INACTIVE',?,1) RETURNING id")
      .bind(`Legacy receipt - ${b.session} - ${b.due}`, b.amountKobo, current.id, account.id, u.department_id, u.id).first<{ id: number }>();
    dueId = due!.id;
    await db.prepare('INSERT INTO obligations(user_id,due_id,level,requested) VALUES(?,?,?,1)').bind(u.id, dueId, u.level).run();
    const ob = await db.prepare('SELECT id FROM obligations WHERE user_id=? AND due_id=?').bind(u.id, dueId).first<{ id: number }>();
    const row = await db.prepare('INSERT INTO teller_requests(obligation_id,bank,teller_number,paid_on,amount_kobo,photo_key,notes,legacy,legacy_session,legacy_due) VALUES(?,?,?,?,?,?,?,1,?,?) RETURNING id,status')
      .bind(ob!.id, b.bank, b.tellerNumber, b.paidOn, b.amountKobo, key, b.notes || null, b.session, b.due).first();
    return c.json(row, 201);
  } catch (e) {
    await c.env.TELLERS.delete(key);
    if (dueId) {
      await db.prepare('DELETE FROM obligations WHERE due_id=?').bind(dueId).run();
      await db.prepare('DELETE FROM dues WHERE id=?').bind(dueId).run();
    }
    if (String(e).includes('A payment for this due')) return deny('A payment for this due is waiting for confirmation. Check it before sending a teller.', 409);
    if (String(e).includes('This due is already paid')) return deny('This due is already paid.', 409);
    if (String(e).includes('teller_pending_once')) return deny('A teller for this due is already waiting for review', 409);
    if (String(e).includes('UNIQUE')) return deny('This teller number has already been used', 409);
    throw e;
  }
});

// Students see their own; officers see their scope.
const LIST = `SELECT t.id,t.bank,t.teller_number,t.paid_on,t.amount_kobo,d.amount_kobo due_kobo,t.status,t.reason,t.reviewed_by,t.notes,t.photo_key,t.legacy,u.full_name,u.matric,COALESCE(t.legacy_due,d.name) due,COALESCE(t.legacy_session,s.label) session,acct.label accounting_session
  FROM teller_requests t JOIN obligations o ON o.id=t.obligation_id JOIN users u ON u.id=o.user_id JOIN dues d ON d.id=o.due_id JOIN academic_sessions s ON s.id=d.session_id
  LEFT JOIN payments pay ON pay.teller_request_id=t.id AND pay.status='SUCCESSFUL' LEFT JOIN academic_sessions acct ON acct.id=pay.accounting_session_id
  WHERE (?1='STUDENT' AND u.id=?2 OR ?1<>'STUDENT' AND (?3='' OR instr(','||?3||',', ','||u.department_id||',')>0))`;
const readers = requireRole('STUDENT', 'SUPER_ADMIN', 'FACULTY_PRESIDENT', 'DEPT_PRESIDENT', 'TREASURER', 'FIN_SECRETARY', 'FACULTY_ADVISOR');
tellers.get('/teller-requests', readers, async (c) => {
  const u = c.get('user');
  const { results } = await c.env.DB.prepare(`${LIST} ORDER BY t.id DESC LIMIT 200`).bind(u.role, u.id, userDepartments(u).join(',')).all<Record<string, unknown>>();
  return c.json({ requests: results.map(({ photo_key, ...r }) => r) });
});
tellers.get('/teller-requests/:id/photo', readers, async (c) => {
  const u = c.get('user');
  const row = await c.env.DB.prepare(`${LIST} AND t.id=?4`).bind(u.role, u.id, userDepartments(u).join(','), Number(c.req.param('id'))).first<{ photo_key: string }>();
  const file = row && (await c.env.TELLERS.get(row.photo_key));
  if (!file) return deny('Photo not found', 404);
  return c.body(await file.arrayBuffer(), 200, { 'Content-Type': file.httpMetadata?.contentType ?? 'image/jpeg', 'Cache-Control': 'private, no-store' });
});

tellers.post('/teller-requests/:id/decision', officer, async (c) => {
  const b = z.object({ approve: z.boolean(), reason: z.string().trim().optional() }).parse(await c.req.json());
  const u = c.get('user'), db = c.env.DB, rid = Number(c.req.param('id'));
  const row = await db.prepare(`${LIST} AND t.id=?4`).bind(u.role, u.id, userDepartments(u).join(','), rid).first<{ status: string; session: string; amount_kobo: number; due_kobo: number; reviewed_by: number | null }>();
  if (!row) return deny('This teller was not found', 404);
  if (row.status !== 'PENDING') {
    const same = row.reviewed_by === u.id && (b.approve ? row.status === 'APPROVED' : row.status === 'REJECTED');
    if (same) return c.body(null, 204);
    return deny('This teller was already reviewed', 409);
  }
  if (b.approve && row.amount_kobo !== row.due_kobo) return deny('The due amount changed after this teller was sent. Reject it and ask the student to submit a new teller.', 409);
  const audit = db.prepare('INSERT INTO audit_logs(actor_id,action,target,detail) VALUES(?,?,?,?)').bind(u.id, 'TELLER_DECISION', String(rid), JSON.stringify(b));
  if (!b.approve) {
    if (!b.reason) deny('Give a reason for rejecting');
    await db.batch([db.prepare("UPDATE teller_requests SET status='REJECTED', reason=?, reviewed_by=? WHERE id=? AND status='PENDING'").bind(b.reason, u.id, rid), audit]);
  } else {
    const ref = `TLR-${rid}-${randomBytes(6).toString('hex')}`;
    const code = `NCS-${row.session.slice(2, 4)}-${randomBytes(5).toString('hex').toUpperCase()}`;
    const binds = [[rid, ref], [rid, ref, u.id, code], [rid, ref, u.id], [rid]];
    // Each statement gets the placeholders up to the highest number it uses.
    await db.batch([db.prepare(APPROVE_TELLER[0]).bind(...binds[0]), db.prepare(APPROVE_TELLER[1]).bind(...binds[1]), db.prepare(APPROVE_TELLER[2]).bind(...binds[2]), db.prepare(APPROVE_TELLER[3]).bind(...binds[3]), audit]);
  }
  return c.body(null, 204);
});
