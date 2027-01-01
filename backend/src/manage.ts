import { Hono, type Context } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { z } from 'zod';
import { requireRole, userDepartments, type App, type User } from './auth';
import { APPROVERS, initialStatus, nextStatus } from './approvals';
import { paystack } from './paystack';
import { hashPassword } from './security';
import { CORRECT_TO_400_PLUS, DELETE_MISTAKEN_CURRENT_DUES, MAINTENANCE_FEE, MISTAKEN_CURRENT_DUES, PREVIOUS_SESSION, SET_LEVEL_400_PLUS, SET_LEVEL_CURRENT, SYNC } from './sql';

export const manage = new Hono<App>();
const deny = (message: string, status: 403 | 404 | 409 | 422 = 422): never => { throw new HTTPException(status, { message }); };
const STAFF = ['SUPER_ADMIN', 'FACULTY_PRESIDENT', 'DEPT_PRESIDENT', 'TREASURER', 'FIN_SECRETARY', 'DEPT_ADVISOR', 'FACULTY_ADVISOR'];
const DETAIL = STAFF.filter((r) => r !== 'DEPT_ADVISOR'); // departmental advisors see totals and students, not individual transactions
const GRADUATED_VIEW = ['SUPER_ADMIN', 'FACULTY_PRESIDENT', 'FACULTY_ADVISOR'];
const id = z.coerce.number().int().positive();
const scope = (u: User) => userDepartments(u).join(',');
const isOfficer = (u: User) => u.role === 'TREASURER' || u.role === 'FIN_SECRETARY';
const strictScope = (u: User) => +isOfficer(u);
const inScope = (u: User, departmentId: number | null) => {
  const mine = userDepartments(u);
  return mine.length ? departmentId !== null && mine.includes(departmentId) : departmentId === null;
};
const dueDepartments = async (db: D1Database, dueId: number) =>
  (await db.prepare('SELECT department_id FROM due_departments WHERE due_id=?').bind(dueId).all<{ department_id: number }>()).results.map((d) => d.department_id);
const dueDepartmentIds = (childIds: number[], primary: number | null) => childIds.length ? childIds : primary === null ? [] : [primary];
const log = (c: Context<App>, action: string, target: string, detail?: unknown) =>
  c.env.DB.prepare('INSERT INTO audit_logs(actor_id,action,target,detail) VALUES(?,?,?,?)').bind(c.get('user').id, action, target, detail ? JSON.stringify(detail) : null);

async function send(c: Context<App>, name: string, rows: Record<string, unknown>[]) {
  if (c.req.query('format') !== 'csv') return c.json({ rows });
  await log(c, 'EXPORT', name, c.req.query()).run();
  // The leading quote stops spreadsheet formulas typed into names.
  const cell = (v: unknown) => `"${String(v ?? '').replace(/^[=+\-@\t\r]/, "'$&").replaceAll('"', '""')}"`;
  const keys = Object.keys(rows[0] ?? {});
  return c.body('\uFEFF' + [keys, ...rows.map((r) => keys.map((k) => r[k]))].map((l) => l.map(cell).join(',')).join('\r\n'), 200,
    { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="${name}.csv"` });
}

type DuesWithHistory = { name: string; has_payment: number; has_teller: number };
async function plan400Plus(c: Context<App>, sid: number) {
  const db = c.env.DB;
  const current = await db.prepare('SELECT id FROM academic_sessions WHERE is_current=1').first<{ id: number }>();
  if (!current) return deny('No current session is set', 409);
  const previous = await db.prepare(PREVIOUS_SESSION).first<{ id: number }>();
  if (!previous) return deny('A previous academic session is required for 400++', 409);
  const { results } = await db.prepare(MISTAKEN_CURRENT_DUES).bind(sid).all<DuesWithHistory>();
  const blocked = results.filter((r) => r.has_payment || r.has_teller);
  if (blocked.length) return deny(`This student already has a payment or teller on a current-session due (${blocked.map((r) => r.name).join(', ')}). Resolve it before setting 400++.`, 409);
  return { currentId: current.id, previousId: previous.id, removedDues: results.map((r) => r.name) };
}

// ---- Public settings and departments
manage.get('/settings/maintenance', requireRole(...STAFF), async (c) => {
  const fee = await c.env.DB.prepare(MAINTENANCE_FEE).first<{ value: string }>();
  return c.json({ maintenanceKobo: Number(fee?.value ?? 0) });
});
manage.get('/settings', async (c) => c.json({ settings: (await c.env.DB.prepare("SELECT key,value FROM settings WHERE key IN('association_name','contact_phones','support_email')").all()).results }));
manage.get('/departments', async (c) => c.json({ departments: (await c.env.DB.prepare('SELECT id,name FROM departments WHERE active=1 ORDER BY name').all()).results }));
const editors = requireRole('SUPER_ADMIN', 'FACULTY_PRESIDENT');
manage.get('/departments/all', editors, async (c) => c.json({ departments: (await c.env.DB.prepare('SELECT id,name,active FROM departments ORDER BY name').all()).results }));
manage.patch('/settings', editors, async (c) => {
  const b = z.object({ association_name: z.string().min(2), contact_phones: z.string(), support_email: z.string().email().or(z.literal('')) }).partial().parse(await c.req.json());
  await c.env.DB.batch([...Object.entries(b).map(([k, v]) => c.env.DB.prepare('UPDATE settings SET value=? WHERE key=?').bind(v, k)), log(c, 'SETTINGS', 'contacts', b)]);
  return c.body(null, 204);
});
manage.post('/departments', editors, async (c) => {
  const b = z.object({ name: z.string().trim().min(3) }).parse(await c.req.json());
  await c.env.DB.batch([c.env.DB.prepare('INSERT INTO departments(name) VALUES(?)').bind(b.name), log(c, 'DEPARTMENT_ADDED', b.name)]);
  return c.body(null, 201);
});
manage.patch('/departments/:id', editors, async (c) => {
  const b = z.object({ name: z.string().trim().min(3), active: z.boolean() }).parse(await c.req.json());
  await c.env.DB.batch([c.env.DB.prepare('UPDATE departments SET name=?, active=? WHERE id=?').bind(b.name, +b.active, id.parse(c.req.param('id'))), log(c, 'DEPARTMENT_EDITED', b.name, b)]);
  return c.body(null, 204);
});
// Soft delete: the department disappears from pickers, but students, dues, payments and receipts keep their history.
manage.delete('/departments/:id', editors, async (c) => {
  const did = id.parse(c.req.param('id'));
  const dept = await c.env.DB.prepare('SELECT name FROM departments WHERE id=?').bind(did).first<{ name: string }>();
  if (!dept) return deny('Department not found', 404);
  await c.env.DB.batch([c.env.DB.prepare('UPDATE departments SET active=0 WHERE id=?').bind(did), log(c, 'DEPARTMENT_DELETED', String(did), { name: dept.name })]);
  return c.body(null, 204);
});

manage.get('/academic-sessions', requireRole(), async (c) => c.json({ sessions: (await c.env.DB.prepare('SELECT id,label,is_current,promoted_at FROM academic_sessions ORDER BY label DESC').all()).results }));
manage.get('/session-edits', requireRole('SUPER_ADMIN', 'FACULTY_PRESIDENT'), async (c) => c.json({ edits: (await c.env.DB.prepare("SELECT e.id,e.session_id,e.previous_label,e.proposed_label,e.proposed_by,e.created_at,u.full_name proposed_by_name FROM session_edits e JOIN users u ON u.id=e.proposed_by WHERE e.status='PENDING_FACULTY' ORDER BY e.created_at").all()).results }));
manage.get('/banks', requireRole('TREASURER', 'FIN_SECRETARY', 'SUPER_ADMIN', 'FACULTY_PRESIDENT', 'DEPT_PRESIDENT'), async (c) => c.json({ banks: await paystack(c.env.PAYSTACK_SECRET_KEY, '/bank?currency=NGN') }));

// ---- Administrators
const boss = requireRole('SUPER_ADMIN');
const adminReaders = requireRole('SUPER_ADMIN', 'FACULTY_PRESIDENT', 'FACULTY_ADVISOR');
const adminEditors = requireRole('SUPER_ADMIN', 'FACULTY_PRESIDENT');
const adminShape = z.object({ role: z.enum(STAFF as [string, ...string[]]), departmentId: id.nullable().optional(), departmentIds: z.array(id).optional() });
const chosenDepartments = (b: { departmentId?: number | null; departmentIds?: number[] }) =>
  [...new Set(b.departmentIds?.length ? b.departmentIds : b.departmentId ? [b.departmentId] : [])];
const checkScope = (role: string, departments: number[]) => {
  if (role.startsWith('DEPT_') && !departments.length) deny('This role needs at least one department');
  if ((role.startsWith('FACULTY_') || role === 'SUPER_ADMIN') && departments.length) deny('This role is faculty wide');
};
manage.get('/admins', adminReaders, async (c) => c.json({ admins: (await c.env.DB.prepare("SELECT u.id,u.full_name,u.email,u.phone,u.role,u.department_id,u.active,(u.totp_secret IS NOT NULL) AS two_factor,(SELECT group_concat(department_id) FROM user_departments x WHERE x.user_id=u.id) department_ids FROM users u WHERE u.role<>'STUDENT' ORDER BY u.full_name").all()).results }));
manage.post('/admins', adminEditors, async (c) => {
  const b = adminShape.extend({ fullName: z.string().min(2), email: z.string().trim().toLowerCase().email(), temporaryPassword: z.string().min(12) }).parse(await c.req.json());
  if (c.get('user').role === 'FACULTY_PRESIDENT' && b.role === 'SUPER_ADMIN') deny('Only a super admin can add a super admin', 403);
  const departments = chosenDepartments(b);
  checkScope(b.role, departments);
  const row = await c.env.DB.prepare('INSERT INTO users(role,full_name,email,department_id,password_hash,must_change_password) VALUES(?,?,?,?,?,1) RETURNING id')
    .bind(b.role, b.fullName, b.email, departments[0] ?? null, hashPassword(b.temporaryPassword)).first<{ id: number }>();
  await c.env.DB.batch([
    ...departments.map((d) => c.env.DB.prepare('INSERT INTO user_departments VALUES(?,?)').bind(row!.id, d)),
    log(c, 'ADMIN_ADDED', b.email, { role: b.role, departmentIds: departments })]);
  return c.body(null, 201);
});
manage.patch('/admins/:id', adminEditors, async (c) => {
  const b = adminShape.extend({ active: z.boolean() }).parse(await c.req.json());
  const target = id.parse(c.req.param('id'));
  if (target === c.get('user').id) deny('You cannot change your own administrator account', 403);
  const targetUser = await c.env.DB.prepare("SELECT role FROM users WHERE id=? AND role<>'STUDENT'").bind(target).first<{ role: string }>();
  if (!targetUser) return deny('Administrator not found', 404);
  if (c.get('user').role === 'FACULTY_PRESIDENT' && (targetUser.role === 'SUPER_ADMIN' || b.role === 'SUPER_ADMIN')) deny('Only a super admin can change super admin access', 403);
  const departments = chosenDepartments(b);
  checkScope(b.role, departments);
  await c.env.DB.batch([
    c.env.DB.prepare("UPDATE users SET role=?, department_id=?, active=? WHERE id=? AND role<>'STUDENT'").bind(b.role, departments[0] ?? null, +b.active, target),
    c.env.DB.prepare('DELETE FROM user_departments WHERE user_id=?').bind(target),
    ...departments.map((d) => c.env.DB.prepare('INSERT INTO user_departments VALUES(?,?)').bind(target, d)),
    c.env.DB.prepare('DELETE FROM login_sessions WHERE user_id=?').bind(target),
    log(c, 'ADMIN_EDITED', String(target), { ...b, departmentIds: departments })]);
  return c.body(null, 204);
});

manage.patch('/admins/:id/profile', adminEditors, async (c) => {
  const target = id.parse(c.req.param('id'));
  const targetUser = await c.env.DB.prepare("SELECT id,role FROM users WHERE id=? AND role<>'STUDENT'").bind(target).first<{ id: number; role: string }>();
  if (!targetUser) return deny('Administrator not found', 404);
  if (c.get('user').role === 'FACULTY_PRESIDENT' && targetUser.role === 'SUPER_ADMIN') deny('Only a super admin can edit a super admin profile', 403);
  const b = z.object({ fullName: z.string().trim().min(2).max(120), email: z.string().trim().toLowerCase().email(), phone: z.string().trim().max(30).optional() }).strict().parse(await c.req.json());
  if (await c.env.DB.prepare('SELECT 1 FROM users WHERE lower(email)=? AND id<>?').bind(b.email, target).first()) deny('That email is already in use', 422);
  const phone = b.phone?.trim() || null;
  await c.env.DB.batch([
    c.env.DB.prepare("UPDATE users SET full_name=?,email=?,phone=? WHERE id=? AND role<>'STUDENT'").bind(b.fullName, b.email, phone, target),
    log(c, 'ADMIN_PROFILE_UPDATED', String(target), { fullName: b.fullName, email: b.email, phone, targetRole: targetUser.role })]);
  return c.body(null, 204);
});

manage.post('/admins/:id/reset-two-factor', adminEditors, async (c) => {
  const target = id.parse(c.req.param('id'));
  if (target === c.get('user').id) deny('You cannot reset your own two-factor here', 403);
  const targetUser = await c.env.DB.prepare("SELECT role FROM users WHERE id=? AND role<>'STUDENT'").bind(target).first<{ role: string }>();
  if (!targetUser) return deny('Administrator not found', 404);
  if (c.get('user').role === 'FACULTY_PRESIDENT' && targetUser.role === 'SUPER_ADMIN') deny('Only a super admin can reset a super admin two-factor', 403);
  await c.env.DB.batch([c.env.DB.prepare('UPDATE users SET totp_secret=NULL, totp_pending=NULL WHERE id=?').bind(target), log(c, 'TWO_FACTOR_RESET', String(target))]);
  return c.body(null, 204);
});

// ---- Dues and accounts: lists, edits, retiring
const staff = requireRole(...STAFF);
manage.get('/dues', staff, async (c) => {
  const d = scope(c.get('user'));
  const dues = await c.env.DB.prepare(`SELECT dues.*,s.label session_label,
    (SELECT reason FROM approvals WHERE entity='dues' AND entity_id=dues.id ORDER BY id DESC LIMIT 1) reason,
    (SELECT group_concat(department_id) FROM due_departments x WHERE x.due_id=dues.id) department_ids
    FROM dues JOIN academic_sessions s ON s.id=dues.session_id WHERE dues.legacy=0 AND (
      (?2=1 AND (
        (?1='' AND NOT EXISTS(SELECT 1 FROM due_departments x WHERE x.due_id=dues.id) AND dues.department_id IS NULL)
        OR (?1<>'' AND (EXISTS(SELECT 1 FROM due_departments x WHERE x.due_id=dues.id AND instr(','||?1||',', ','||x.department_id||',')>0)
          OR (NOT EXISTS(SELECT 1 FROM due_departments x WHERE x.due_id=dues.id) AND dues.department_id IS NOT NULL AND instr(','||?1||',', ','||dues.department_id||',')>0)))
      ))
      OR (?2=0 AND (?1='' OR
        EXISTS(SELECT 1 FROM due_departments x WHERE x.due_id=dues.id AND instr(','||?1||',', ','||x.department_id||',')>0)
        OR (NOT EXISTS(SELECT 1 FROM due_departments x WHERE x.due_id=dues.id) AND (dues.department_id IS NULL OR instr(','||?1||',', ','||dues.department_id||',')>0))))
    ) ORDER BY dues.id DESC`).bind(d, strictScope(c.get('user'))).all();
  const edits = await c.env.DB.prepare(`SELECT e.*,d.department_id,d.name due_name,d.amount_kobo due_amount_kobo,d.deadline due_deadline,
    d.account_id due_account_id,d.maintenance_override_kobo due_maintenance_kobo,d.status due_status,s.label session_label,
    (SELECT full_name FROM users WHERE id=e.proposed_by) proposed_by_name,
    (SELECT group_concat(department_id) FROM due_departments x WHERE x.due_id=d.id) department_ids
    FROM due_edits e JOIN dues d ON d.id=e.due_id JOIN academic_sessions s ON s.id=d.session_id
    WHERE e.status LIKE 'PENDING%' AND (
      (?2=1 AND (
        (?1='' AND NOT EXISTS(SELECT 1 FROM due_departments x WHERE x.due_id=d.id) AND d.department_id IS NULL)
        OR (?1<>'' AND (EXISTS(SELECT 1 FROM due_departments x WHERE x.due_id=d.id AND instr(','||?1||',', ','||x.department_id||',')>0)
          OR (NOT EXISTS(SELECT 1 FROM due_departments x WHERE x.due_id=d.id) AND d.department_id IS NOT NULL AND instr(','||?1||',', ','||d.department_id||',')>0)))
      ))
      OR (?2=0 AND (?1='' OR
        EXISTS(SELECT 1 FROM due_departments x WHERE x.due_id=d.id AND instr(','||?1||',', ','||x.department_id||',')>0)
        OR (NOT EXISTS(SELECT 1 FROM due_departments x WHERE x.due_id=d.id) AND (d.department_id IS NULL OR instr(','||?1||',', ','||d.department_id||',')>0))))
    )`).bind(d, strictScope(c.get('user'))).all();
  return c.json({ dues: dues.results, pendingEdits: edits.results });
});
manage.get('/payout-accounts', requireRole(...DETAIL), async (c) =>
  c.json({ accounts: (await c.env.DB.prepare("SELECT id,label,account_name,account_number,department_id,status,retire_status,proposed_by,retire_by,(SELECT reason FROM approvals WHERE entity='payout_accounts' AND entity_id=payout_accounts.id ORDER BY id DESC LIMIT 1) reason FROM payout_accounts WHERE (?2=1 AND ((?1='' AND department_id IS NULL) OR (?1<>'' AND department_id IS NOT NULL AND instr(','||?1||',', ','||department_id||',')>0))) OR (?2=0 AND (?1='' OR department_id IS NULL OR instr(','||?1||',', ','||department_id||',')>0))").bind(scope(c.get('user')), strictScope(c.get('user'))).all()).results }));

const changes = z.object({ name: z.string().min(3), amountKobo: z.number().int().min(10000), deadline: z.string().date().nullable(), accountId: id, maintenanceKobo: z.number().int().min(0).nullable(), active: z.boolean() }).partial().strict();
manage.post('/dues/:id/edits', requireRole('TREASURER', 'FIN_SECRETARY', 'SUPER_ADMIN'), async (c) => {
  const b = changes.parse(await c.req.json());
  const u = c.get('user'), db = c.env.DB;
  const due = await db.prepare("SELECT * FROM dues WHERE id=? AND status IN('ACTIVE','INACTIVE')").bind(id.parse(c.req.param('id'))).first<any>();
  const deptIds = due ? dueDepartmentIds(await dueDepartments(db, due.id), due.department_id) : [];
  const mine = userDepartments(u);
  const visible = !due ? false : isOfficer(u)
    ? (mine.length ? deptIds.some((d) => mine.includes(d)) : deptIds.length === 0)
    : !mine.length || deptIds.length === 0 || deptIds.some((d) => mine.includes(d));
  if (!due || !visible) deny('Due not found', 404);
  if (b.maintenanceKobo !== undefined && (u.role !== 'SUPER_ADMIN' || Object.keys(b).length > 1)) deny('The super admin changes the maintenance fee on its own', 403);
  if (b.accountId) {
    const account = await db.prepare("SELECT department_id FROM payout_accounts WHERE id=? AND status='ACTIVE'").bind(b.accountId).first<{ department_id: number | null }>();
    const accountOk = !account ? false : isOfficer(u)
      ? (mine.length ? account.department_id !== null && deptIds.includes(account.department_id) : account.department_id === null)
      : account.department_id === null || (mine.length ? mine.includes(account.department_id) : deptIds.length === 0 || deptIds.includes(account.department_id));
    if (!accountOk) deny('Choose an active account for this due');
  }
  // The maintenance fee goes straight to the faculty president; other edits follow the due's scope.
  const status = b.maintenanceKobo === undefined ? initialStatus(u, { department_id: due.department_id, department_ids: deptIds, proposed_by: u.id }) : 'PENDING_FACULTY';
  await db.batch([db.prepare('INSERT INTO due_edits(due_id,changes,status,proposed_by) VALUES(?,?,?,?)').bind(due.id, JSON.stringify(b), status, u.id), log(c, 'DUE_EDIT_PROPOSED', String(due.id), b)]);
  return c.body(null, 201);
});
manage.post('/due-edits/:id/decision', requireRole(...APPROVERS), async (c) => {
  const b = z.object({ approve: z.boolean(), reason: z.string().optional() }).parse(await c.req.json());
  if (!b.approve && !b.reason) deny('Give a reason for rejecting');
  const u = c.get('user'), db = c.env.DB, eid = id.parse(c.req.param('id'));
  const e = await db.prepare('SELECT e.*,d.department_id,d.account_id due_account_id,d.status due_status FROM due_edits e JOIN dues d ON d.id=e.due_id WHERE e.id=?').bind(eid).first<any>();
  if (!e) return deny('Due change not found', 404);
  const deptIds = dueDepartmentIds(await dueDepartments(db, e.due_id), e.department_id);
  const next = nextStatus(e.status, u, { ...e, department_ids: deptIds }, b.approve);
  if (!next) {
    const prior = await db.prepare('SELECT decision FROM approvals WHERE entity=? AND entity_id=? AND admin_id=? ORDER BY id DESC LIMIT 1').bind('due_edits', eid, u.id).first<{ decision: string }>();
    if (prior && (b.approve ? prior.decision !== 'REJECTED' : prior.decision === 'REJECTED')) return c.json({ status: e.status });
    return deny('This due change was already reviewed or is not yours to decide', 409);
  }
  const status = next === 'ACTIVE' ? 'APPROVED' : next!;
  const x = changes.parse(JSON.parse(e.changes));
  const cols: Record<string, unknown> = { name: x.name, amount_kobo: x.amountKobo, deadline: x.deadline, account_id: x.accountId, maintenance_override_kobo: x.maintenanceKobo, status: x.active === undefined ? undefined : x.active ? 'ACTIVE' : 'INACTIVE' };
  const set = status === 'APPROVED' ? Object.entries(cols).filter(([, v]) => v !== undefined) : [];
  const resultingActive = x.active === undefined ? e.due_status === 'ACTIVE' : x.active;
  if (status === 'APPROVED' && resultingActive) {
    const account = await db.prepare("SELECT 1 FROM payout_accounts WHERE id=? AND status='ACTIVE'").bind(x.accountId ?? e.due_account_id).first();
    if (!account) return deny('The payout account for this change is no longer active. Choose another account and send the change again.', 409);
  }
  await db.batch([...set.map(([col, v]) => db.prepare(`UPDATE dues SET ${col}=? WHERE id=?`).bind(v, e.due_id)),
    db.prepare('UPDATE due_edits SET status=? WHERE id=?').bind(status, eid),
    db.prepare('INSERT INTO approvals(entity,entity_id,admin_id,decision,reason) VALUES(?,?,?,?,?)').bind('due_edits', eid, u.id, status, b.reason ?? null),
    db.prepare(SYNC), log(c, 'DUE_EDIT_DECISION', String(eid), b)]);
  return c.json({ status });
});
// Retiring follows the account scope: departmental first, then faculty; faculty-wide goes straight to faculty.
const IN_USE = `SELECT 1 FROM dues d WHERE d.account_id=? AND (d.status IN('ACTIVE','PENDING_OFFICER','PENDING_DEPT','PENDING_FACULTY')
  OR EXISTS(SELECT 1 FROM obligations o WHERE o.due_id=d.id AND NOT EXISTS(SELECT 1 FROM payments p WHERE p.obligation_id=o.id AND p.status='SUCCESSFUL'))) LIMIT 1`;
manage.post('/payout-accounts/:id/retire', requireRole('TREASURER', 'FIN_SECRETARY'), async (c) => {
  const aid = id.parse(c.req.param('id')), u = c.get('user'), db = c.env.DB;
  const a = await db.prepare("SELECT department_id FROM payout_accounts WHERE id=? AND status='ACTIVE' AND retire_status IS NULL").bind(aid).first<{ department_id: number | null }>();
  if (!a) return deny('Account not found', 404);
  if (!inScope(u, a.department_id)) return deny('Account not found', 404);
  if (await db.prepare(IN_USE).bind(aid).first()) deny('Move the dues using this account to another one first', 409);
  const status = initialStatus(u, { department_id: a.department_id, proposed_by: u.id });
  await db.batch([db.prepare('UPDATE payout_accounts SET retire_status=?, retire_by=? WHERE id=?').bind(status, u.id, aid), log(c, 'RETIRE_PROPOSED', String(aid), { status })]);
  return c.body(null, 204);
});
manage.post('/payout-accounts/:id/retire/decision', requireRole(...APPROVERS), async (c) => {
  const b = z.object({ approve: z.boolean(), reason: z.string().optional() }).parse(await c.req.json());
  if (!b.approve && !b.reason) deny('Give a reason for rejecting');
  const aid = id.parse(c.req.param('id')), u = c.get('user'), db = c.env.DB;
  const a = await db.prepare('SELECT department_id,retire_status,retire_by FROM payout_accounts WHERE id=?').bind(aid).first<{ department_id: number | null; retire_status: string | null; retire_by: number }>();
  if (!a) return deny('Payout account not found', 404);
  const next = a.retire_status ? nextStatus(a.retire_status, u, { department_id: a.department_id, proposed_by: a.retire_by }, b.approve) : null;
  if (!next) {
    const prior = await db.prepare("SELECT detail FROM audit_logs WHERE action='RETIRE_DECISION' AND target=? AND actor_id=? ORDER BY id DESC LIMIT 1").bind(String(aid), u.id).first<{ detail: string }>();
    const previous = prior ? (() => { try { return JSON.parse(prior.detail) as { approve?: boolean }; } catch { return {}; } })() : null;
    if (previous && previous.approve === b.approve) return c.body(null, 204);
    return deny('This retirement was already reviewed or is not yours to decide', 409);
  }
  const final = next === 'ACTIVE';
  if (final && (await db.prepare(IN_USE).bind(aid).first())) deny('A due now uses this account. Move it first', 409);
  await db.batch([db.prepare("UPDATE payout_accounts SET retire_status=?, status=CASE WHEN ?=1 THEN 'RETIRED' ELSE status END WHERE id=?").bind(final || next === 'REJECTED' ? null : next, +final, aid), log(c, 'RETIRE_DECISION', String(aid), b)]);
  return c.body(null, 204);
});

manage.get('/banks/resolve', requireRole('TREASURER', 'FIN_SECRETARY'), async (c) => {
  const q = z.object({ bankCode: z.string().regex(/^\w{3,10}$/), accountNumber: z.string().regex(/^\d{10}$/) }).parse(c.req.query());
  return c.json(await paystack<{ account_name: string }>(c.env.PAYSTACK_SECRET_KEY, `/bank/resolve?account_number=${q.accountNumber}&bank_code=${q.bankCode}`));
});
manage.post('/reports/print-log', staff, async (c) => {
  const { report } = z.object({ report: z.string().max(300) }).parse(await c.req.json());
  await log(c, 'EXPORT_PDF', report).run();
  return c.body(null, 204);
});

// ---- Full student profile editing for super admins and the faculty president.
const profile = z.object({
  fullName: z.string().trim().min(2), matric: z.string().trim().toUpperCase().min(5).nullable(),
  email: z.string().trim().toLowerCase().email(), phone: z.string().trim().min(7),
  departmentId: z.number().int().positive(), level: z.enum(['100', '200', '300', '400', '400++', 'EXT']), active: z.boolean(),
});
manage.get('/students/:id', editors, async (c) => {
  const sid = id.parse(c.req.param('id'));
  const student = await c.env.DB.prepare(`SELECT u.id,u.full_name,u.matric,u.email,u.phone,u.department_id,u.active,u.level_session_id,
    CASE WHEN u.level='400' AND u.level_session_id IS NOT NULL AND u.level_session_id<>(SELECT id FROM academic_sessions WHERE is_current=1) THEN '400++' ELSE u.level END level,
    s.label last_session
    FROM users u LEFT JOIN academic_sessions s ON s.id=u.level_session_id WHERE u.id=? AND u.role='STUDENT'`).bind(sid).first();
  if (!student) return deny('Student not found', 404);
  return c.json({ student });
});
manage.patch('/students/:id', editors, async (c) => {
  const sid = id.parse(c.req.param('id')), db = c.env.DB;
  const b = profile.parse(await c.req.json());
  const student = await db.prepare(`SELECT id,email,matric,level,level_session_id,department_id,active FROM users WHERE id=? AND role='STUDENT'`).bind(sid)
    .first<{ id: number; email: string; matric: string | null; level: string; level_session_id: number | null; department_id: number | null; active: number }>();
  if (!student) return deny('Student not found', 404);
  if (!(await db.prepare('SELECT id FROM departments WHERE id=? AND active=1').bind(b.departmentId).first())) return deny('Unknown department');
  if (b.matric && (await db.prepare('SELECT id FROM users WHERE upper(matric)=? AND id<>?').bind(b.matric, sid).first())) return deny('That matric number is already registered', 409);
  if (await db.prepare('SELECT id FROM users WHERE lower(email)=? AND id<>?').bind(b.email, sid).first()) return deny('That email is already registered', 409);
  const current = await db.prepare('SELECT id FROM academic_sessions WHERE is_current=1').first<{ id: number }>();
  const previousLevel = student.level === '400' && student.level_session_id !== null && current && student.level_session_id !== current.id ? '400++' : student.level;
  const levelChanged = b.level !== previousLevel;
  const work: D1PreparedStatement[] = [db.prepare("UPDATE users SET full_name=?,matric=?,email=?,phone=?,department_id=?,active=? WHERE id=? AND role='STUDENT'")
    .bind(b.fullName, b.matric, b.email, b.phone, b.departmentId, +b.active, sid)];
  let removedDues: string[] = [];
  if (levelChanged && b.level === '400++') {
    const plan = await plan400Plus(c, sid);
    work.push(db.prepare(SET_LEVEL_400_PLUS).bind(sid));
    work.push(db.prepare(DELETE_MISTAKEN_CURRENT_DUES).bind(sid));
    removedDues = plan.removedDues;
  } else if (levelChanged) {
    if (!current) return deny('No current session is set', 409);
    work.push(db.prepare(SET_LEVEL_CURRENT).bind(b.level, sid));
    work.push(db.prepare(SYNC));
  } else if (!student.active && b.active) {
    if (previousLevel === '400++') {
      work.push(db.prepare(SET_LEVEL_400_PLUS).bind(sid));
    } else {
      if (!current) return deny('No current session is set', 409);
      work.push(db.prepare('UPDATE users SET level_session_id=? WHERE id=?').bind(current.id, sid));
      work.push(db.prepare(SYNC));
    }
  } else if (student.department_id !== b.departmentId) {
    work.push(db.prepare(SYNC));
  }
  if (b.email !== student.email || !b.active) work.push(db.prepare('DELETE FROM login_sessions WHERE user_id=?').bind(sid));
  work.push(log(c, 'STUDENT_PROFILE_EDITED', String(sid), { ...b, previousLevel, previousEmail: student.email, previousMatric: student.matric, removedDues }));
  await db.batch(work);
  return c.body(null, 204);
});

// ---- A graduate registered as 400 by mistake. Move them to 400++ and drop the dues that created.
manage.post('/students/:id/correct-400-plus', boss, async (c) => {
  const sid = id.parse(c.req.param('id')), db = c.env.DB;
  const student = await db.prepare(`SELECT level,level_session_id,(SELECT id FROM academic_sessions WHERE is_current=1) current_session FROM users WHERE id=? AND role='STUDENT'`).bind(sid)
    .first<{ level: string; level_session_id: number | null; current_session: number | null }>();
  if (!student) return deny('Student not found', 404);
  if (student.level !== '400' || (student.level_session_id !== null && student.level_session_id !== student.current_session)) return deny('Only a 400 level student on the current session can be corrected to 400++.');
  const plan = await plan400Plus(c, sid);
  const corrected = await db.prepare(CORRECT_TO_400_PLUS).bind(sid).run();
  if (!corrected.meta.changes) return deny('This student could not be corrected. Refresh and try again.', 409);
  await db.batch([
    db.prepare(DELETE_MISTAKEN_CURRENT_DUES).bind(sid),
    log(c, 'STUDENT_CORRECTED_400_PLUS', String(sid), { previousSessionId: plan.previousId, removedDues: plan.removedDues }),
  ]);
  return c.body(null, 204);
});

// ---- Lists and reports (?format=csv to export). Departmental staff see only their department.
manage.get('/reports/students', requireRole(...STAFF), async (c) => {
  const q = (c.req.query('q') ?? '').trim().slice(0, 120);
  const { results } = await c.env.DB.prepare(`SELECT u.id,u.active,u.full_name,u.matric,d.name department,u.level,
    (SELECT COUNT(*) FROM obligations o JOIN dues y ON y.id=o.due_id WHERE o.user_id=u.id AND y.legacy=0 AND (?5='' OR y.name=?5) AND (?6='' OR y.session_id=(SELECT id FROM academic_sessions WHERE label=?6)) AND NOT EXISTS(SELECT 1 FROM payments p WHERE p.obligation_id=o.id AND p.status='SUCCESSFUL')) unpaid_dues
    FROM users u LEFT JOIN departments d ON d.id=u.department_id WHERE u.role='STUDENT' AND (?1='' OR instr(','||?1||',', ','||u.department_id||',')>0) AND (?2='' OR u.level=?2)
    AND NOT (u.level='400' AND u.level_session_id IS NOT NULL AND u.level_session_id<>(SELECT id FROM academic_sessions WHERE is_current=1))
    AND (instr(lower(u.full_name), lower(?3))>0 OR instr(lower(COALESCE(u.matric,'')), lower(?3))>0) AND (?4='' OR instr(','||?4||',', ','||u.department_id||',')>0) AND ((?5='' AND ?6='') OR EXISTS(SELECT 1 FROM obligations o JOIN dues x ON x.id=o.due_id JOIN academic_sessions s ON s.id=x.session_id WHERE o.user_id=u.id AND (?5='' OR x.name=?5) AND (?6='' OR s.label=?6))) ORDER BY u.full_name LIMIT 5000`)
    .bind(scope(c.get('user')), c.req.query('level') ?? '', q, c.req.query('department') ?? '', c.req.query('due') ?? '', c.req.query('session') ?? '').all();
  return send(c, 'students', results);
});
manage.get('/reports/graduates', requireRole(...GRADUATED_VIEW), async (c) => {
  const q = (c.req.query('q') ?? '').trim().slice(0, 120);
  const { results } = await c.env.DB.prepare(`SELECT u.id,u.active,u.full_name,u.matric,d.name department,'400++' level,s.label last_session,
    (SELECT COUNT(*) FROM obligations o JOIN dues y ON y.id=o.due_id WHERE o.user_id=u.id AND y.legacy=0 AND NOT EXISTS(SELECT 1 FROM payments p WHERE p.obligation_id=o.id AND p.status='SUCCESSFUL')) unpaid_dues
    FROM users u LEFT JOIN departments d ON d.id=u.department_id LEFT JOIN academic_sessions s ON s.id=u.level_session_id
    WHERE u.role='STUDENT' AND u.level='400' AND u.level_session_id IS NOT NULL AND u.level_session_id<>(SELECT id FROM academic_sessions WHERE is_current=1)
    AND (?1='' OR instr(','||?1||',', ','||u.department_id||',')>0) AND (instr(lower(u.full_name), lower(?2))>0 OR instr(lower(COALESCE(u.matric,'')), lower(?2))>0)
    AND (?3='' OR instr(','||?3||',', ','||u.department_id||',')>0) AND (?4='' OR s.label=?4)
    ORDER BY s.label DESC, u.full_name LIMIT 5000`)
    .bind(scope(c.get('user')), q, c.req.query('department') ?? '', c.req.query('session') ?? '').all();
  return send(c, 'graduates', results);
});
manage.get('/reports/transactions', requireRole(...DETAIL), async (c) => {
  const q = (c.req.query('q') ?? '').trim().slice(0, 120);
  const due = (c.req.query('due') ?? '').trim().slice(0, 120);
  const { results } = await c.env.DB.prepare(`SELECT p.reference,u.full_name,u.matric,
    COALESCE(t.legacy_due,x.name) due,COALESCE(t.legacy_session,s.label) due_session,acct.label accounting_session,p.accounting_date,
    p.method,p.status,p.due_kobo/100.0 due_naira,p.maintenance_kobo/100.0 maintenance_naira,p.fee_kobo/100.0 fee_naira,p.created_at,p.paid_at,p.legacy,p.legacy_session
    FROM payments p JOIN obligations o ON o.id=p.obligation_id JOIN users u ON u.id=o.user_id JOIN dues x ON x.id=o.due_id JOIN academic_sessions s ON s.id=x.session_id
    LEFT JOIN teller_requests t ON t.id=p.teller_request_id LEFT JOIN academic_sessions acct ON acct.id=p.accounting_session_id
    WHERE (?1='' OR instr(','||?1||',', ','||u.department_id||',')>0) AND (?2='' OR acct.label=?2)
    AND date(COALESCE(p.accounting_date,p.paid_at,p.created_at)) BETWEEN ?3 AND ?4
    AND (instr(lower(p.reference), lower(?5))>0 OR instr(lower(u.full_name), lower(?5))>0 OR instr(lower(COALESCE(u.matric,'')), lower(?5))>0) AND (?6='' OR instr(','||?6||',', ','||u.department_id||',')>0) AND (?7='' OR instr(lower(COALESCE(t.legacy_due,x.name)), lower(?7))>0)
    ORDER BY p.id DESC LIMIT 5000`)
    .bind(scope(c.get('user')), c.req.query('session') ?? '', c.req.query('from') ?? '2000-01-01', c.req.query('to') ?? '2999-12-31', q, c.req.query('department') ?? '', due).all();
  return send(c, 'transactions', results);
});
manage.get('/reports/summary', staff, async (c) => {
  const bind = [scope(c.get('user')), c.req.query('session') ?? '', c.req.query('level') ?? '', c.req.query('department') ?? '', c.req.query('due') ?? ''] as const;
  const expected = await c.env.DB.prepare(`SELECT d.id department_id,d.name department,COUNT(DISTINCT u.id) students,
    COALESCE(SUM(x.amount_kobo),0)/100.0 expected,
    COALESCE(SUM(CASE WHEN p.id IS NULL THEN x.amount_kobo ELSE 0 END),0)/100.0 outstanding
    FROM obligations o JOIN users u ON u.id=o.user_id JOIN departments d ON d.id=u.department_id JOIN dues x ON x.id=o.due_id JOIN academic_sessions s ON s.id=x.session_id
    LEFT JOIN payments p ON p.obligation_id=o.id AND p.status='SUCCESSFUL'
    WHERE (?1='' OR instr(','||?1||',', ','||u.department_id||',')>0) AND x.legacy=0 AND (?2='' OR s.label=?2)
    AND (?3='' OR u.level=?3) AND (?4='' OR instr(','||?4||',', ','||u.department_id||',')>0) AND (?5='' OR x.name=?5)
    GROUP BY d.id,d.name`).bind(...bind).all<Record<string, unknown>>();
  const collected = await c.env.DB.prepare(`SELECT d.id department_id,d.name department,
    COALESCE(SUM(p.due_kobo),0)/100.0 collected,
    COALESCE(SUM(CASE WHEN p.method='PAYSTACK' THEN p.due_kobo ELSE 0 END),0)/100.0 online,
    COALESCE(SUM(CASE WHEN p.method='TELLER' THEN p.due_kobo ELSE 0 END),0)/100.0 offline
    FROM payments p JOIN obligations o ON o.id=p.obligation_id JOIN users u ON u.id=o.user_id JOIN departments d ON d.id=u.department_id JOIN dues x ON x.id=o.due_id
    LEFT JOIN teller_requests t ON t.id=p.teller_request_id LEFT JOIN academic_sessions acct ON acct.id=p.accounting_session_id
    WHERE p.status='SUCCESSFUL' AND (?1='' OR instr(','||?1||',', ','||u.department_id||',')>0) AND (?2='' OR acct.label=?2)
    AND (?3='' OR u.level=?3) AND (?4='' OR instr(','||?4||',', ','||u.department_id||',')>0) AND (?5='' OR COALESCE(t.legacy_due,x.name)=?5)
    GROUP BY d.id,d.name`).bind(...bind).all<Record<string, unknown>>();
  type Summary = { department_id: number; department: string; students: number; expected: number; collected: number; online: number; offline: number; outstanding: number };
  const rows = new Map<number, Summary>();
  for (const raw of expected.results) {
    const id = Number(raw.department_id);
    rows.set(id, { department_id: id, department: String(raw.department ?? ''), students: Number(raw.students ?? 0), expected: Number(raw.expected ?? 0), collected: 0, online: 0, offline: 0, outstanding: Number(raw.outstanding ?? 0) });
  }
  for (const raw of collected.results) {
    const id = Number(raw.department_id);
    const row = rows.get(id) ?? { department_id: id, department: String(raw.department ?? ''), students: 0, expected: 0, collected: 0, online: 0, offline: 0, outstanding: 0 };
    row.collected = Number(raw.collected ?? 0); row.online = Number(raw.online ?? 0); row.offline = Number(raw.offline ?? 0);
    rows.set(id, row);
  }
  return send(c, 'summary', [...rows.values()].sort((a, b) => a.department.localeCompare(b.department)));
});
manage.get('/reports/reconciliation', requireRole('SUPER_ADMIN', 'TREASURER', 'FIN_SECRETARY'), async (c) => {
  const q = z.object({ from: z.string().date(), to: z.string().date() }).parse(c.req.query());
  const remote: { reference: string }[] = [];
  for (let page = 1; page <= 20; page++) {
    const batch = await paystack<{ reference: string }[]>(c.env.PAYSTACK_SECRET_KEY, `/transaction?status=success&perPage=100&page=${page}&from=${q.from}T00:00:00Z&to=${q.to}T23:59:59Z`);
    remote.push(...batch);
    if (batch.length < 100) break;
    if (page === 20) deny('Too many payments. Choose a shorter date range');
  }
  const { results } = await c.env.DB.prepare(`SELECT p.reference,p.status,u.department_id,date(p.paid_at) paid FROM payments p JOIN obligations o ON o.id=p.obligation_id JOIN users u ON u.id=o.user_id WHERE p.method='PAYSTACK'`).all<any>();
  const dept = scope(c.get('user')), mine = new Set(userDepartments(c.get('user'))), ours = new Map(results.map((r) => [r.reference, r])), theirs = new Set(remote.map((r) => r.reference));
  const rows = [
    ...remote.filter((r) => ours.get(r.reference)?.status !== 'SUCCESSFUL').map((r) => ({ reference: r.reference, problem: 'Paid at Paystack, not marked paid here' })),
    ...results.filter((r) => r.status === 'SUCCESSFUL' && r.paid >= q.from && r.paid <= q.to && !theirs.has(r.reference)).map((r) => ({ reference: r.reference, problem: 'Marked paid here, not in Paystack list' })),
  ].filter((r) => !dept || (ours.get(r.reference)?.department_id !== undefined && mine.has(ours.get(r.reference)!.department_id)));
  return send(c, 'reconciliation', rows);
});

// ---- Audit and security
const auditReaders = requireRole('SUPER_ADMIN', 'FACULTY_PRESIDENT', 'FACULTY_ADVISOR');
manage.get('/audit-logs', auditReaders, async (c) => send(c, 'audit-log', (await c.env.DB.prepare('SELECT a.created_at,u.full_name,a.action,a.target,a.detail FROM audit_logs a LEFT JOIN users u ON u.id=a.actor_id ORDER BY a.created_at DESC, a.id DESC LIMIT 1000').all()).results));
manage.get('/security-events', boss, async (c) => c.json({ events: (await c.env.DB.prepare("SELECT id,event,identifier,ip,created_at,resolved FROM security_events WHERE event='LOGIN_FAILED' ORDER BY created_at DESC, id DESC LIMIT 500").all()).results }));
manage.patch('/security-events/:id', boss, async (c) => {
  await c.env.DB.prepare('UPDATE security_events SET resolved=1 WHERE id=?').bind(id.parse(c.req.param('id'))).run();
  return c.body(null, 204);
});
