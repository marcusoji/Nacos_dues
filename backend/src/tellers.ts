import { randomBytes } from 'node:crypto';
import { Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { z } from 'zod';
import { requireRole, throttle, type App } from './auth';
import { APPROVE_TELLER, OLD_DUES } from './sql';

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
  await throttle(c, 'TELLER_UPLOAD', String(u.id), 10);
  let obligationId = b.obligationId;
  if (b.dueId) {
    // An earlier-session due has no obligation until the student asks to pay it.
    if (!(await db.prepare(`${OLD_DUES} AND d.id=?3`).bind(u.department_id, u.id, b.dueId).first())) deny('That earlier-session due is not available to you', 409);
    await db.prepare('INSERT OR IGNORE INTO obligations(user_id,due_id,level,requested) SELECT id,?,level,1 FROM users WHERE id=?').bind(b.dueId, u.id).run();
    obligationId = (await db.prepare('SELECT id FROM obligations WHERE user_id=? AND due_id=?').bind(u.id, b.dueId).first<{ id: number }>())!.id;
  }
  const o = await db.prepare(`SELECT d.amount_kobo FROM obligations o JOIN dues d ON d.id=o.due_id WHERE o.id=? AND o.user_id=?
    AND NOT EXISTS(SELECT 1 FROM payments p WHERE p.obligation_id=o.id AND p.status='SUCCESSFUL')
    AND NOT EXISTS(SELECT 1 FROM teller_requests t WHERE t.obligation_id=o.id AND t.status='PENDING')`).bind(obligationId!, u.id).first<{ amount_kobo: number }>();
  if (!o) return deny('This due cannot take a teller now', 409);
  if (b.amountKobo < o.amount_kobo) deny('The teller amount is less than the due');
  const photo = Buffer.from(b.photoBase64, 'base64');
  const type = imageType(photo);
  if (!type || photo.length > 30 * 1024) deny('Upload a JPEG or WebP photo of 30KB or less');
  const key = `teller/${randomBytes(16).toString('hex')}`;
  await c.env.TELLERS.put(key, photo, { httpMetadata: { contentType: type! } });
  try {
    const row = await db.prepare('INSERT INTO teller_requests(obligation_id,bank,teller_number,paid_on,amount_kobo,photo_key,notes) VALUES(?,?,?,?,?,?,?) RETURNING id,status')
      .bind(obligationId!, b.bank, b.tellerNumber, b.paidOn, b.amountKobo, key, b.notes || null).first();
    return c.json(row, 201);
  } catch (e) {
    await c.env.TELLERS.delete(key);
    if (String(e).includes('UNIQUE')) return deny('This teller number has already been used', 409);
    throw e;
  }
});

// Students see their own; officers see their scope.
const LIST = `SELECT t.id,t.bank,t.teller_number,t.paid_on,t.amount_kobo,t.status,t.reason,t.notes,t.photo_key,u.full_name,u.matric,d.name due,s.label session
  FROM teller_requests t JOIN obligations o ON o.id=t.obligation_id JOIN users u ON u.id=o.user_id JOIN dues d ON d.id=o.due_id JOIN academic_sessions s ON s.id=d.session_id
  WHERE (?1='STUDENT' AND u.id=?2 OR ?1<>'STUDENT' AND (?3 IS NULL OR u.department_id=?3))`;
const readers = requireRole('STUDENT', 'SUPER_ADMIN', 'FACULTY_PRESIDENT', 'DEPT_PRESIDENT', 'TREASURER', 'FIN_SECRETARY', 'FACULTY_ADVISOR');
tellers.get('/teller-requests', readers, async (c) => {
  const u = c.get('user');
  const { results } = await c.env.DB.prepare(`${LIST} ORDER BY t.id DESC LIMIT 200`).bind(u.role, u.id, u.department_id).all<Record<string, unknown>>();
  return c.json({ requests: results.map(({ photo_key, ...r }) => r) });
});
tellers.get('/teller-requests/:id/photo', readers, async (c) => {
  const u = c.get('user');
  const row = await c.env.DB.prepare(`${LIST} AND t.id=?4`).bind(u.role, u.id, u.department_id, Number(c.req.param('id'))).first<{ photo_key: string }>();
  const file = row && (await c.env.TELLERS.get(row.photo_key));
  if (!file) return deny('Photo not found', 404);
  return c.body(await file.arrayBuffer(), 200, { 'Content-Type': file.httpMetadata?.contentType ?? 'image/jpeg', 'Cache-Control': 'private, no-store' });
});

tellers.post('/teller-requests/:id/decision', officer, async (c) => {
  const b = z.object({ approve: z.boolean(), reason: z.string().trim().optional() }).parse(await c.req.json());
  const u = c.get('user'), db = c.env.DB, rid = Number(c.req.param('id'));
  const row = await db.prepare(`${LIST} AND t.id=?4`).bind(u.role, u.id, u.department_id, rid).first<{ status: string; session: string }>();
  if (!row || row.status !== 'PENDING') return deny('This request is not waiting for review', 409);
  const audit = db.prepare('INSERT INTO audit_logs(actor_id,action,target,detail) VALUES(?,?,?,?)').bind(u.id, 'TELLER_DECISION', String(rid), JSON.stringify(b));
  if (!b.approve) {
    if (!b.reason) deny('Give a reason for rejecting');
    await db.batch([db.prepare("UPDATE teller_requests SET status='REJECTED', reason=?, reviewed_by=? WHERE id=? AND status='PENDING'").bind(b.reason, u.id, rid), audit]);
  } else {
    const ref = `TLR-${rid}-${randomBytes(6).toString('hex')}`;
    const code = `NCS-${row.session.slice(2, 4)}-${randomBytes(5).toString('hex').toUpperCase()}`;
    const binds = [[rid, ref], [rid, ref, u.id, code], [rid, ref, u.id]];
    // Each statement gets the placeholders up to the highest number it uses.
    await db.batch([db.prepare(APPROVE_TELLER[0]).bind(...binds[0]), db.prepare(APPROVE_TELLER[1]).bind(...binds[1]), db.prepare(APPROVE_TELLER[2]).bind(...binds[2]), audit]);
  }
  return c.body(null, 204);
});
