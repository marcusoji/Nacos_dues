import { randomBytes } from 'node:crypto';
import { Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { z } from 'zod';
import { requireRole, throttle, userDepartments, type App } from './auth';
import { checkPassword } from './security';
import { DELETE_MISTAKEN_CURRENT_DUES, MISTAKEN_CURRENT_DUES, OLD_DUES, PREVIOUS_SESSION, SET_LEVEL_400_PLUS, SET_LEVEL_CURRENT, SYNC } from './sql';

export const requests = new Hono<App>();
const deny = (message: string, status: 403 | 404 | 409 | 422 = 422): never => { throw new HTTPException(status, { message }); };
requests.patch('/students/me', requireRole('STUDENT'), async (c) => {
  const b = z.object({ fullName: z.string().trim().min(2), email: z.string().trim().toLowerCase().email(), phone: z.string().trim().min(7), currentPassword: z.string().max(128).optional() }).parse(await c.req.json());
  // A new email controls password reset, so a signed-in browser alone is not enough to change it.
  if (b.email !== c.get('user').email) {
    const forgive = await throttle(c, 'PASSWORD_CHECK', String(c.get('user').id), 5);
    if (!checkPassword(b.currentPassword ?? '', c.get('user').password_hash)) deny('Enter your current password to change your email', 403);
    await forgive();
  }
  await c.env.DB.prepare('UPDATE users SET full_name=?, email=?, phone=? WHERE id=?').bind(b.fullName, b.email, b.phone, c.get('user').id).run();
  return c.body(null, 204);
});
requests.get('/dues/old', requireRole('STUDENT'), async (c) => {
  const u = c.get('user');
  return c.json({ dues: (await c.env.DB.prepare(OLD_DUES).bind(u.department_id, u.id).all()).results });
});

const create = z.discriminatedUnion('type', [
  z.object({ type: z.literal('OLD_DUE'), dueId: z.number().int() }),
  z.object({ type: z.literal('PROFILE'), field: z.enum(['matric', 'department', 'level']), value: z.string().trim().toUpperCase().min(1) }),
  z.object({ type: z.literal('MAINTENANCE_FEE'), amountKobo: z.number().int().min(0).max(1000000) }),
  z.object({ type: z.literal('DEFER_ADMISSION'), note: z.string().trim().min(10).max(1000),
    letterBase64: z.string().min(100).max(60_000), letterName: z.string().trim().min(3).max(120) }),
]);
const MIN_LETTER = 25 * 1024, MAX_LETTER = 30 * 1024;
const letterType = (b: Buffer) => b.subarray(0, 3).toString('hex') === 'ffd8ff' ? 'image/jpeg'
  : b.subarray(0, 8).toString('hex') === '89504e470d0a1a0a' ? 'image/png'
  : b.subarray(0, 4).toString() === 'RIFF' && b.subarray(8, 12).toString() === 'WEBP' ? 'image/webp' : null;
requests.post('/requests', requireRole('STUDENT', 'SUPER_ADMIN'), async (c) => {
  const b = create.parse(await c.req.json());
  const u = c.get('user'), db = c.env.DB;
  await throttle(c, 'REQUEST', String(u.id), 20);
  if ((b.type === 'MAINTENANCE_FEE') !== (u.role === 'SUPER_ADMIN')) deny('Not allowed', 403);
  if (b.type === 'OLD_DUE' && !(await db.prepare(`${OLD_DUES} AND d.id=?3`).bind(u.department_id, u.id, b.dueId).first())) deny('That due cannot be requested');
  if (b.type === 'PROFILE' && b.field === 'level' && !['100', '200', '300', '400', '400++', 'EXT'].includes(b.value)) deny('Unknown level');
  if (b.type === 'DEFER_ADMISSION') {
    if (u.role !== 'STUDENT') deny('Only a student can request deferred admission', 403);
    if (await db.prepare("SELECT 1 FROM requests WHERE type='DEFER_ADMISSION' AND requested_by=? AND status='PENDING'").bind(u.id).first()) deny('You already have a deferred admission request waiting', 409);
    const letter = Buffer.from(b.letterBase64, 'base64');
    const kind = letterType(letter);
    if (!kind) deny('Attach the signed letter as an image (JPG, PNG or WebP)');
    if (letter.length < MIN_LETTER || letter.length > MAX_LETTER) deny('The letter image must be between 25KB and 30KB');
    const key = `deferrals/${randomBytes(16).toString('hex')}`;
    await c.env.TELLERS.put(key, letter, { httpMetadata: { contentType: kind! } });
    try {
      return c.json(await db.prepare('INSERT INTO requests(type,requested_by,payload,letter_key,letter_name) VALUES(?,?,?,?,?) RETURNING id,status')
        .bind('DEFER_ADMISSION', u.id, JSON.stringify({ note: b.note }), key, b.letterName).first(), 201);
    } catch (e) {
      await c.env.TELLERS.delete(key);
      throw e;
    }
  }
  const { type, ...payload } = b;
  const json = JSON.stringify(payload);
  if (await db.prepare("SELECT 1 FROM requests WHERE type=? AND requested_by=? AND payload=? AND status='PENDING'").bind(type, u.id, json).first()) deny('Already waiting for approval', 409);
  return c.json(await db.prepare('INSERT INTO requests(type,requested_by,payload) VALUES(?,?,?) RETURNING id,status').bind(type, u.id, json).first(), 201);
});

export const DECIDERS: Record<string, string[]> = { OLD_DUE: ['TREASURER', 'FIN_SECRETARY'], PROFILE: ['SUPER_ADMIN'], MAINTENANCE_FEE: ['FACULTY_PRESIDENT'], DEFER_ADMISSION: ['SUPER_ADMIN', 'FACULTY_PRESIDENT'] };
requests.get('/requests', requireRole(), async (c) => {
  const u = c.get('user');
  const mine = u.role === 'STUDENT' || u.role === 'SUPER_ADMIN' && c.req.query('mine') === '1';
  const types = Object.keys(DECIDERS).filter((t) => DECIDERS[t].includes(u.role));
  const deptIds = userDepartments(u);
  const { results } = await c.env.DB.prepare(`SELECT r.*,x.full_name,x.matric,x.department_id FROM requests r JOIN users x ON x.id=r.requested_by ORDER BY r.id DESC LIMIT 500`).all<any>();
  return c.json({ requests: results.filter((r) => (mine ? r.requested_by === u.id : types.includes(r.type) && (!deptIds.length || deptIds.includes(r.department_id)))) });
});

requests.get('/requests/:id/letter', requireRole('STUDENT', 'SUPER_ADMIN', 'FACULTY_PRESIDENT'), async (c) => {
  const u = c.get('user'), rid = Number(c.req.param('id'));
  const r = await c.env.DB.prepare('SELECT requested_by,letter_key,letter_name FROM requests WHERE id=?').bind(rid)
    .first<{ requested_by: number; letter_key: string | null; letter_name: string | null }>();
  if (!r?.letter_key || (u.role === 'STUDENT' && r.requested_by !== u.id)) return deny('Letter not found', 404);
  const file = await c.env.TELLERS.get(r.letter_key);
  if (!file) return deny('Letter not found', 404);
  const name = (r.letter_name || 'signed-letter').replace(/[^\w.\- ]/g, '_');
  return c.body(await file.arrayBuffer(), 200, {
    'Content-Type': file.httpMetadata?.contentType ?? 'application/octet-stream',
    'Content-Disposition': `inline; filename="${name}"`,
    'Cache-Control': 'private, no-store',
  });
});
requests.post('/requests/:id/decision', requireRole('TREASURER', 'FIN_SECRETARY', 'SUPER_ADMIN', 'FACULTY_PRESIDENT'), async (c) => {
  const b = z.object({ approve: z.boolean(), reason: z.string().trim().optional() }).parse(await c.req.json());
  const u = c.get('user'), db = c.env.DB, rid = Number(c.req.param('id'));
  const r = await db.prepare('SELECT r.*,x.department_id FROM requests r JOIN users x ON x.id=r.requested_by WHERE r.id=?').bind(rid).first<any>();
  if (!r) return deny('Request not found', 404);
  const allowed = DECIDERS[r.type].includes(u.role) && r.requested_by !== u.id && (!userDepartments(u).length || userDepartments(u).includes(r.department_id));
  if (!allowed) deny('Not allowed', 403);
  if (r.status !== 'PENDING') {
    const same = r.decided_by === u.id && (b.approve ? r.status === 'APPROVED' : r.status === 'REJECTED');
    if (same) return c.body(null, 204);
    return deny('This request was already reviewed', 409);
  }
  if (!b.approve && !b.reason) deny('Give a reason for rejecting');
  const p = JSON.parse(r.payload);
  const work: D1PreparedStatement[] = [];
  let removedDues: string[] = [];
  if (b.approve && r.type === 'DEFER_ADMISSION') {
    if (!r.letter_key) deny('This request has no signed letter attached', 409);
    work.push(db.prepare("UPDATE users SET active=0 WHERE id=? AND role='STUDENT'").bind(r.requested_by));
    work.push(db.prepare('DELETE FROM login_sessions WHERE user_id=?').bind(r.requested_by));
  }
  if (b.approve && r.type === 'OLD_DUE') work.push(db.prepare('INSERT OR IGNORE INTO obligations(user_id,due_id,level,requested) SELECT id,?,level,1 FROM users WHERE id=?').bind(p.dueId, r.requested_by));
  if (b.approve && r.type === 'MAINTENANCE_FEE') work.push(db.prepare("UPDATE settings SET value=? WHERE key='maintenance_fee_kobo'").bind(String(p.amountKobo)));
  if (b.approve && r.type === 'PROFILE') {
    if (p.field === 'department') {
      const d = await db.prepare('SELECT id FROM departments WHERE upper(name)=? AND active=1').bind(p.value).first<{ id: number }>();
      if (!d) deny('Unknown department');
      work.push(db.prepare('UPDATE users SET department_id=? WHERE id=?').bind(d!.id, r.requested_by));
    } else if (p.field === 'level' && p.value === '400++') {
      const current = await db.prepare('SELECT id FROM academic_sessions WHERE is_current=1').first<{ id: number }>();
      if (!current) return deny('No current session is set', 409);
      const previous = await db.prepare(PREVIOUS_SESSION).first<{ id: number }>();
      if (!previous) return deny('A previous academic session is required for 400++', 409);
      const { results } = await db.prepare(MISTAKEN_CURRENT_DUES).bind(r.requested_by).all<{ name: string; has_payment: number; has_teller: number }>();
      const blocked = results.filter((x) => x.has_payment || x.has_teller);
      if (blocked.length) deny(`This student already has a payment or teller on a current-session due (${blocked.map((x) => x.name).join(', ')}). Resolve it before approving 400++.`, 409);
      work.push(db.prepare(SET_LEVEL_400_PLUS).bind(r.requested_by));
      work.push(db.prepare(DELETE_MISTAKEN_CURRENT_DUES).bind(r.requested_by));
      removedDues = results.map((x) => x.name);
    } else if (p.field === 'level') work.push(db.prepare(SET_LEVEL_CURRENT).bind(p.value, r.requested_by));
    else work.push(db.prepare('UPDATE users SET matric=? WHERE id=?').bind(p.value, r.requested_by));
    work.push(db.prepare(SYNC));
  }
  await db.batch([...work,
    db.prepare('UPDATE requests SET status=?, decided_by=?, reason=? WHERE id=?').bind(b.approve ? 'APPROVED' : 'REJECTED', u.id, b.reason ?? null, rid),
    db.prepare('INSERT INTO audit_logs(actor_id,action,target,detail) VALUES(?,?,?,?)').bind(u.id, 'REQUEST_DECISION', String(rid), JSON.stringify({ ...b, removedDues }))]);
  return c.body(null, 204);
});
