import { Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { z } from 'zod';
import { requireRole, throttle, userDepartments, type App } from './auth';
import { checkPassword } from './security';
import { DELETE_MISTAKEN_CURRENT_DUES, MISTAKEN_CURRENT_DUES, OLD_DUES, PREVIOUS_SESSION, SET_LEVEL_400_PLUS, SET_LEVEL_CURRENT, SYNC } from './sql';

export const requests = new Hono<App>();
const deny = (message: string, status: 403 | 409 | 422 = 422): never => { throw new HTTPException(status, { message }); };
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
]);
requests.post('/requests', requireRole('STUDENT', 'SUPER_ADMIN'), async (c) => {
  const b = create.parse(await c.req.json());
  const u = c.get('user'), db = c.env.DB;
  await throttle(c, 'REQUEST', String(u.id), 20);
  if ((b.type === 'MAINTENANCE_FEE') !== (u.role === 'SUPER_ADMIN')) deny('Not allowed', 403);
  if (b.type === 'OLD_DUE' && !(await db.prepare(`${OLD_DUES} AND d.id=?3`).bind(u.department_id, u.id, b.dueId).first())) deny('That due cannot be requested');
  if (b.type === 'PROFILE' && b.field === 'level' && !['100', '200', '300', '400', '400++', 'EXT'].includes(b.value)) deny('Unknown level');
  const { type, ...payload } = b;
  const json = JSON.stringify(payload);
  if (await db.prepare("SELECT 1 FROM requests WHERE type=? AND requested_by=? AND payload=? AND status='PENDING'").bind(type, u.id, json).first()) deny('Already waiting for approval', 409);
  return c.json(await db.prepare('INSERT INTO requests(type,requested_by,payload) VALUES(?,?,?) RETURNING id,status').bind(type, u.id, json).first(), 201);
});

const DECIDERS: Record<string, string[]> = { OLD_DUE: ['TREASURER', 'FIN_SECRETARY'], PROFILE: ['SUPER_ADMIN'], MAINTENANCE_FEE: ['FACULTY_PRESIDENT'] };
requests.get('/requests', requireRole(), async (c) => {
  const u = c.get('user');
  const mine = u.role === 'STUDENT' || u.role === 'SUPER_ADMIN' && c.req.query('mine') === '1';
  const types = Object.keys(DECIDERS).filter((t) => DECIDERS[t].includes(u.role));
  const deptIds = userDepartments(u);
  const { results } = await c.env.DB.prepare(`SELECT r.*,x.full_name,x.matric,x.department_id FROM requests r JOIN users x ON x.id=r.requested_by ORDER BY r.id DESC LIMIT 500`).all<any>();
  return c.json({ requests: results.filter((r) => (mine ? r.requested_by === u.id : types.includes(r.type) && (!deptIds.length || deptIds.includes(r.department_id)))) });
});

requests.post('/requests/:id/decision', requireRole('TREASURER', 'FIN_SECRETARY', 'SUPER_ADMIN', 'FACULTY_PRESIDENT'), async (c) => {
  const b = z.object({ approve: z.boolean(), reason: z.string().trim().optional() }).parse(await c.req.json());
  const u = c.get('user'), db = c.env.DB, rid = Number(c.req.param('id'));
  const r = await db.prepare('SELECT r.*,x.department_id FROM requests r JOIN users x ON x.id=r.requested_by WHERE r.id=?').bind(rid).first<any>();
  if (!r || r.status !== 'PENDING') return deny('This request is not waiting for review', 409);
  if (!DECIDERS[r.type].includes(u.role) || r.requested_by === u.id || (userDepartments(u).length && !userDepartments(u).includes(r.department_id))) deny('Not allowed', 403);
  if (!b.approve && !b.reason) deny('Give a reason for rejecting');
  const p = JSON.parse(r.payload);
  const work: D1PreparedStatement[] = [];
  let removedDues: string[] = [];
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
