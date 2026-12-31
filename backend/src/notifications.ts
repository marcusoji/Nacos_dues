import { Hono } from 'hono';
import { z } from 'zod';
import { requireRole, userDepartments, type App, type User } from './auth';
import { nextStatus } from './approvals';
import { DECIDERS } from './requests';

export const notifications = new Hono<App>();

type Row = Record<string, any>;
type Item = { key: string; kind: 'action' | 'approved' | 'rejected'; title: string; detail: string; href: string; at: string | null };

const parseJson = (value: unknown): Row => {
  try { return typeof value === 'string' ? JSON.parse(value) : value as Row; } catch { return {}; }
};
const ids = (value: unknown): number[] => Array.isArray(value) ? value.map(Number).filter(Number.isFinite) : typeof value === 'string' && value ? value.split(',').map(Number).filter(Number.isFinite) : [];
const money = (kobo: unknown) => `₦${(Number(kobo) / 100).toLocaleString('en-NG')}`;
const when = (value: unknown) => String(value ?? '');
const isOfficer = (u: User) => u.role === 'TREASURER' || u.role === 'FIN_SECRETARY';
const inScope = (u: User, departments: number[]) => {
  const mine = userDepartments(u);
  return mine.length === 0 || departments.some((d) => mine.includes(d));
};
const requestLabel = (type: string, payload: Row) => type === 'OLD_DUE' ? `Old due request${payload.dueId ? ` · Earlier due #${payload.dueId}` : ''}`
  : type === 'PROFILE' ? `Profile ${String(payload.field ?? 'change')} change${payload.value ? ` to ${payload.value}` : ''}`
  : type === 'MAINTENANCE_FEE' ? `Maintenance fee ${money(payload.amountKobo)}`
  : 'Deferred admission';
const dueChanges = (raw: unknown) => {
  const changes = parseJson(raw);
  const parts: string[] = [];
  if (changes.name !== undefined) parts.push(`name → ${changes.name}`);
  if (changes.amountKobo !== undefined) parts.push(`amount → ${money(changes.amountKobo)}`);
  if (changes.deadline !== undefined) parts.push(`deadline → ${changes.deadline || 'none'}`);
  if (changes.active !== undefined) parts.push(changes.active ? 'set active' : 'set inactive');
  if (changes.maintenanceKobo !== undefined) parts.push(`maintenance → ${money(changes.maintenanceKobo)}`);
  return parts.join(' · ') || 'Details updated';
};
const decision = (detail: unknown) => {
  const parsed = parseJson(detail);
  return { approved: parsed.approve === true, reason: typeof parsed.reason === 'string' ? parsed.reason : '' };
};
const item = (key: string, kind: Item['kind'], title: string, detail: string, href: string, at: string | null): Item => ({ key, kind, title, detail, href, at });

async function pendingRequests(db: D1Database, u: User): Promise<Item[]> {
  const types = Object.keys(DECIDERS).filter((type) => DECIDERS[type].includes(u.role));
  if (!types.length) return [];
  const { results } = await db.prepare(`SELECT r.id,r.type,r.payload,NULL created_at,r.requested_by,x.full_name,x.matric,x.department_id
    FROM requests r JOIN users x ON x.id=r.requested_by WHERE r.status='PENDING' ORDER BY r.id DESC LIMIT 100`).all<Row>();
  return results.filter((r) => types.includes(r.type) && r.requested_by !== u.id && inScope(u, [r.department_id]))
    .map((r) => item(`request:${r.id}:pending`, 'action', 'Request needs your review',
      `${r.full_name}${r.matric ? ` · ${r.matric}` : ''} · ${requestLabel(r.type, parseJson(r.payload))}`,
      '/admin/settings', when(r.created_at)));
}

async function pendingTellers(db: D1Database, u: User): Promise<Item[]> {
  if (!isOfficer(u)) return [];
  const { results } = await db.prepare(`SELECT t.id,t.bank,t.teller_number,t.paid_on,t.amount_kobo,COALESCE(t.legacy_due,d.name) due,
    u.full_name,u.matric,u.department_id FROM teller_requests t JOIN obligations o ON o.id=t.obligation_id JOIN users u ON u.id=o.user_id
    JOIN dues d ON d.id=o.due_id WHERE t.status='PENDING' ORDER BY t.id DESC LIMIT 100`).all<Row>();
  return results.filter((r) => inScope(u, [r.department_id])).map((r) => item(`teller:${r.id}:pending`, 'action', 'Bank teller needs your review',
    `${r.full_name}${r.matric ? ` · ${r.matric}` : ''} · ${r.due} · ${money(r.amount_kobo)}`, '/admin/bank-payments', when(r.paid_on)));
}

async function pendingApprovalItems(db: D1Database, u: User): Promise<Item[]> {
  const items: Item[] = [];
  const dues = await db.prepare(`SELECT d.id,d.name,d.amount_kobo,d.status,d.department_id,d.proposed_by,s.label session_label,
    (SELECT group_concat(department_id) FROM due_departments x WHERE x.due_id=d.id) department_ids
    FROM dues d JOIN academic_sessions s ON s.id=d.session_id WHERE d.legacy=0 AND d.status IN('PENDING_OFFICER','PENDING_DEPT','PENDING_FACULTY')
    ORDER BY d.id DESC LIMIT 100`).all<Row>();
  for (const d of dues.results) {
    const departments = ids(d.department_ids).length ? ids(d.department_ids) : d.department_id ? [d.department_id] : [];
    if (!nextStatus(d.status, u, { department_id: d.department_id, department_ids: departments, proposed_by: d.proposed_by }, true)) continue;
    items.push(item(`due:${d.id}:${d.status}`, 'action', 'Due needs your approval', `${d.name} · ${d.session_label} · ${money(d.amount_kobo)}`, '/admin/dues-and-sessions', null));
  }
  const accounts = await db.prepare(`SELECT id,label,department_id,status,proposed_by FROM payout_accounts
    WHERE status IN('PENDING_OFFICER','PENDING_DEPT','PENDING_FACULTY') ORDER BY id DESC LIMIT 100`).all<Row>();
  for (const a of accounts.results) {
    if (!nextStatus(a.status, u, { department_id: a.department_id, proposed_by: a.proposed_by }, true)) continue;
    items.push(item(`account:${a.id}:${a.status}`, 'action', 'Payout account needs your approval', a.label, '/admin/dues-and-sessions', null));
  }
  const edits = await db.prepare(`SELECT e.id,e.status,e.changes,e.proposed_by,d.name,d.department_id,
    (SELECT group_concat(department_id) FROM due_departments x WHERE x.due_id=d.id) department_ids
    FROM due_edits e JOIN dues d ON d.id=e.due_id WHERE e.status LIKE 'PENDING%' ORDER BY e.id DESC LIMIT 100`).all<Row>();
  for (const e of edits.results) {
    const departments = ids(e.department_ids).length ? ids(e.department_ids) : e.department_id ? [e.department_id] : [];
    if (!nextStatus(e.status, u, { department_id: e.department_id, department_ids: departments, proposed_by: e.proposed_by }, true)) continue;
    items.push(item(`due-edit:${e.id}:${e.status}`, 'action', 'Due change needs your approval', `${e.name} · ${dueChanges(e.changes)}`, '/admin/dues-and-sessions', null));
  }
  if (u.role === 'FACULTY_PRESIDENT') {
    const sessions = await db.prepare(`SELECT id,previous_label,proposed_label,proposed_by FROM session_edits WHERE status='PENDING_FACULTY' ORDER BY id DESC LIMIT 100`).all<Row>();
    for (const s of sessions.results) {
      if (s.proposed_by === u.id) continue;
      items.push(item(`session-edit:${s.id}:pending`, 'action', 'Session label needs your approval', `${s.previous_label} → ${s.proposed_label}`, '/admin/dues-and-sessions', null));
    }
  }
  const retires = await db.prepare(`SELECT id,label,department_id,retire_status,retire_by FROM payout_accounts
    WHERE retire_status IN('PENDING_OFFICER','PENDING_DEPT','PENDING_FACULTY') ORDER BY id DESC LIMIT 100`).all<Row>();
  for (const a of retires.results) {
    if (!nextStatus(a.retire_status, u, { department_id: a.department_id, proposed_by: a.retire_by }, true)) continue;
    items.push(item(`account:${a.id}:retire:${a.retire_status}`, 'action', 'Account retirement needs your approval', a.label, '/admin/dues-and-sessions', null));
  }
  return items;
}

async function adminDecisionItems(db: D1Database, u: User): Promise<Item[]> {
  const { results: audits } = await db.prepare(`SELECT id,action,target,detail,created_at,actor_id FROM audit_logs
    WHERE action IN('REQUEST_DECISION','TELLER_DECISION','DECISION','DUE_EDIT_DECISION','SESSION_EDIT_DECISION','RETIRE_DECISION')
    AND actor_id<>? AND created_at>=datetime('now','-30 days') ORDER BY id DESC LIMIT 24`).bind(u.id).all<Row>();
  if (!audits.length) return [];
  const requestIds: number[] = [], tellerIds: number[] = [], dueIds: number[] = [], accountIds: number[] = [], editIds: number[] = [], sessionIds: number[] = [], retireIds: number[] = [];
  for (const a of audits) {
    const rawTarget = String(a.target ?? '');
    const target = Number(rawTarget.includes(':') ? rawTarget.split(':').pop() : rawTarget);
    if (a.action === 'REQUEST_DECISION') requestIds.push(target);
    else if (a.action === 'TELLER_DECISION') tellerIds.push(target);
    else if (a.action === 'DUE_EDIT_DECISION') editIds.push(target);
    else if (a.action === 'SESSION_EDIT_DECISION') sessionIds.push(target);
    else if (a.action === 'RETIRE_DECISION') retireIds.push(target);
    else if (a.action === 'DECISION' && String(a.target).startsWith('dues:')) dueIds.push(target);
    else if (a.action === 'DECISION' && String(a.target).startsWith('payout_accounts:')) accountIds.push(target);
  }
  const placeholders = (list: number[]) => list.map(() => '?').join(',');
  const get = async (tail: string, list: number[]) => list.length ? (await db.prepare(`SELECT ${tail.replace('__IN__', placeholders(list))}`).bind(...list).all<Row>()).results : [];
  const [requests, tellers, dues, accounts, edits, sessions, retires, actors] = await Promise.all([
    get(`r.id,r.type,r.payload,r.status,r.reason,x.full_name,x.matric,x.department_id FROM requests r JOIN users x ON x.id=r.requested_by WHERE r.id IN(__IN__)`, requestIds),
    get(`t.id,t.status,t.amount_kobo,t.reason,COALESCE(t.legacy_due,d.name) due,u.full_name,u.matric,u.department_id FROM teller_requests t JOIN obligations o ON o.id=t.obligation_id JOIN users u ON u.id=o.user_id JOIN dues d ON d.id=o.due_id WHERE t.id IN(__IN__)`, tellerIds),
    get(`d.id,d.name,d.department_id,s.label session_label,(SELECT group_concat(department_id) FROM due_departments x WHERE x.due_id=d.id) department_ids FROM dues d JOIN academic_sessions s ON s.id=d.session_id WHERE d.id IN(__IN__)`, dueIds),
    get(`id,label,department_id FROM payout_accounts WHERE id IN(__IN__)`, accountIds),
    get(`e.id,e.changes,e.due_id,d.name,d.department_id,(SELECT group_concat(department_id) FROM due_departments x WHERE x.due_id=d.id) department_ids FROM due_edits e JOIN dues d ON d.id=e.due_id WHERE e.id IN(__IN__)`, editIds),
    get(`id,previous_label,proposed_label FROM session_edits WHERE id IN(__IN__)`, sessionIds),
    get(`id,label,department_id FROM payout_accounts WHERE id IN(__IN__)`, retireIds),
    get(`id,full_name FROM users WHERE id IN(__IN__)`, [...new Set(audits.map((a) => Number(a.actor_id)).filter(Number.isFinite))]),
  ]);
  const byId = (rows: Row[]) => new Map(rows.map((r) => [Number(r.id), r]));
  const requestMap = byId(requests), tellerMap = byId(tellers), dueMap = byId(dues), accountMap = byId(accounts), editMap = byId(edits), sessionMap = byId(sessions), retireMap = byId(retires), actorMap = byId(actors);
  const items: Item[] = [];
  for (const audit of audits) {
    const d = decision(audit.detail), rawTarget = String(audit.target ?? ''), target = Number(rawTarget.includes(':') ? rawTarget.split(':').pop() : rawTarget), actor = actorMap.get(Number(audit.actor_id))?.full_name ?? 'Another admin';
    let title = '', detail = '', href = '', departments: number[] = [];
    if (audit.action === 'REQUEST_DECISION') {
      const r = requestMap.get(target); if (!r) continue;
      title = `Request ${d.approved ? 'approved' : 'rejected'}`;
      detail = `${r.full_name} · ${requestLabel(r.type, parseJson(r.payload))}${d.reason ? ` · ${d.reason}` : ''}`;
      departments = [r.department_id]; href = '/admin/settings';
    } else if (audit.action === 'TELLER_DECISION') {
      const t = tellerMap.get(target); if (!t) continue;
      title = `Bank teller ${d.approved ? 'approved' : 'rejected'}`;
      detail = `${t.full_name} · ${t.due} · ${money(t.amount_kobo)}${d.reason ? ` · ${d.reason}` : ''}`;
      departments = [t.department_id]; href = '/admin/bank-payments';
    } else if (audit.action === 'DECISION' && String(audit.target).startsWith('dues:')) {
      const due = dueMap.get(target); if (!due) continue;
      title = `Due ${d.approved ? 'approved' : 'rejected'}`;
      detail = `${due.name} · ${due.session_label}${d.reason ? ` · ${d.reason}` : ''}`;
      departments = ids(due.department_ids).length ? ids(due.department_ids) : due.department_id ? [due.department_id] : [];
      href = '/admin/dues-and-sessions';
    } else if (audit.action === 'DECISION' && String(audit.target).startsWith('payout_accounts:')) {
      const account = accountMap.get(target); if (!account) continue;
      title = `Payout account ${d.approved ? 'approved' : 'rejected'}`;
      detail = `${account.label}${d.reason ? ` · ${d.reason}` : ''}`;
      departments = account.department_id ? [account.department_id] : []; href = '/admin/dues-and-sessions';
    } else if (audit.action === 'DUE_EDIT_DECISION') {
      const edit = editMap.get(target); if (!edit) continue;
      title = `Due change ${d.approved ? 'approved' : 'rejected'}`;
      detail = `${edit.name} · ${dueChanges(edit.changes)}${d.reason ? ` · ${d.reason}` : ''}`;
      departments = ids(edit.department_ids).length ? ids(edit.department_ids) : edit.department_id ? [edit.department_id] : [];
      href = '/admin/dues-and-sessions';
    } else if (audit.action === 'SESSION_EDIT_DECISION') {
      const edit = sessionMap.get(target); if (!edit) continue;
      title = `Session label ${d.approved ? 'approved' : 'rejected'}`;
      detail = `${edit.previous_label} → ${edit.proposed_label}${d.reason ? ` · ${d.reason}` : ''}`;
      href = '/admin/dues-and-sessions';
    } else if (audit.action === 'RETIRE_DECISION') {
      const account = retireMap.get(target); if (!account) continue;
      title = `Account retirement ${d.approved ? 'approved' : 'rejected'}`;
      detail = `${account.label}${d.reason ? ` · ${d.reason}` : ''}`;
      departments = account.department_id ? [account.department_id] : []; href = '/admin/dues-and-sessions';
    } else continue;
    if (!inScope(u, departments)) continue;
    items.push(item(`audit:${audit.id}`, d.approved ? 'approved' : 'rejected', title, `${detail} · by ${actor}`, href, when(audit.created_at)));
  }
  return items;
}

async function studentDecisionItems(db: D1Database, u: User): Promise<Item[]> {
  const [requests, tellers] = await Promise.all([
    db.prepare(`SELECT a.id audit_id,a.detail,a.created_at,r.id,r.type,r.payload,r.status,r.reason
      FROM audit_logs a JOIN requests r ON a.action='REQUEST_DECISION' AND CAST(r.id AS TEXT)=a.target
      WHERE r.requested_by=? AND a.created_at>=datetime('now','-30 days') ORDER BY a.id DESC LIMIT 15`).bind(u.id).all<Row>(),
    db.prepare(`SELECT a.id audit_id,a.detail,a.created_at,t.id,t.status,t.amount_kobo,t.reason,COALESCE(t.legacy_due,d.name) due
      FROM audit_logs a JOIN teller_requests t ON a.action='TELLER_DECISION' AND CAST(t.id AS TEXT)=a.target
      JOIN obligations o ON o.id=t.obligation_id JOIN dues d ON d.id=o.due_id
      WHERE o.user_id=? AND a.created_at>=datetime('now','-30 days') ORDER BY a.id DESC LIMIT 15`).bind(u.id).all<Row>(),
  ]);
  const items: Item[] = [];
  for (const r of requests.results) {
    const d = decision(r.detail);
    items.push(item(`audit:${r.audit_id}`, d.approved ? 'approved' : 'rejected', `Your request was ${d.approved ? 'approved' : 'rejected'}`,
      `${requestLabel(r.type, parseJson(r.payload))}${r.reason ? ` · ${r.reason}` : ''}`, r.type === 'OLD_DUE' ? '/student/dashboard' : '/student/edit-profile', when(r.created_at)));
  }
  for (const t of tellers.results) {
    const d = decision(t.detail);
    items.push(item(`audit:${t.audit_id}`, d.approved ? 'approved' : 'rejected', `Bank teller ${d.approved ? 'approved' : 'rejected'}`,
      `${t.due} · ${money(t.amount_kobo)}${t.reason ? ` · ${t.reason}` : ''}`, '/student/bank-payments', when(t.created_at)));
  }
  return items;
}

async function studentPendingItems(db: D1Database, u: User): Promise<Item[]> {
  const items: Item[] = [];
  const requests = await db.prepare(`SELECT id,type,payload,NULL created_at FROM requests WHERE requested_by=? AND status='PENDING' ORDER BY id DESC LIMIT 30`).bind(u.id).all<Row>();
  for (const r of requests.results) items.push(item(`request:${r.id}:pending`, 'action', 'Request waiting for review',
    requestLabel(r.type, parseJson(r.payload)), r.type === 'OLD_DUE' ? '/student/dashboard' : '/student/edit-profile', when(r.created_at)));
  const tellers = await db.prepare(`SELECT t.id,t.bank,t.teller_number,t.paid_on,t.amount_kobo,COALESCE(t.legacy_due,d.name) due
    FROM teller_requests t JOIN obligations o ON o.id=t.obligation_id JOIN dues d ON d.id=o.due_id
    WHERE o.user_id=? AND t.status='PENDING' ORDER BY t.id DESC LIMIT 30`).bind(u.id).all<Row>();
  for (const t of tellers.results) items.push(item(`teller:${t.id}:pending`, 'action', 'Bank teller waiting for review',
    `${t.due} · ${money(t.amount_kobo)} · ${t.bank}`, '/student/bank-payments', when(t.paid_on)));
  const payments = await db.prepare(`SELECT p.id,p.reference,p.due_kobo,p.created_at,d.name due FROM payments p
    JOIN obligations o ON o.id=p.obligation_id JOIN dues d ON d.id=o.due_id
    WHERE o.user_id=? AND p.status='PENDING' ORDER BY p.id DESC LIMIT 30`).bind(u.id).all<Row>();
  for (const p of payments.results) items.push(item(`payment:${p.id}:pending`, 'action', 'Payment waiting for confirmation',
    `${p.due} · ${money(p.due_kobo)}`, `/student/dashboard?reference=${encodeURIComponent(p.reference)}`, when(p.created_at)));
  return items;
}

async function feed(db: D1Database, u: User): Promise<Item[]> {
  const items = u.role === 'STUDENT'
    ? [...await studentPendingItems(db, u), ...await studentDecisionItems(db, u)]
    : [...await pendingRequests(db, u), ...await pendingTellers(db, u), ...await pendingApprovalItems(db, u), ...await adminDecisionItems(db, u)];
  return items.sort((a, b) => String(b.at ?? '').localeCompare(String(a.at ?? ''))).slice(0, 30);
}

notifications.get('/notifications', requireRole(), async (c) => {
  const u = c.get('user'), db = c.env.DB;
  const items = await feed(db, u);
  const { results } = await db.prepare('SELECT notification_key FROM notification_reads WHERE user_id=?').bind(u.id).all<{ notification_key: string }>();
  const read = new Set(results.map((r) => r.notification_key));
  // Pending approvals stay visible until the underlying item is decided.
  const unread = items.filter((item) => item.kind === 'action' || !read.has(item.key));
  return c.json({ items: unread, needsAction: unread.filter((item) => item.kind === 'action').length, updates: unread.filter((item) => item.kind !== 'action').length });
});

notifications.post('/notifications/read', requireRole(), async (c) => {
  const b = z.object({ keys: z.array(z.string().trim().min(1).max(160)).max(100).optional(), all: z.boolean().optional() }).parse(await c.req.json());
  const u = c.get('user'), db = c.env.DB;
  const current = await feed(db, u);
  const actionKeys = new Set(current.filter((item) => item.kind === 'action').map((item) => item.key));
  const keys = (b.all ? current.map((item) => item.key) : b.keys ?? []).filter((key) => !actionKeys.has(key));
  if (!keys.length) return c.body(null, 204);
  await db.batch(keys.map((key) => db.prepare('INSERT OR IGNORE INTO notification_reads(user_id,notification_key) VALUES(?,?)').bind(u.id, key)));
  return c.body(null, 204);
});
