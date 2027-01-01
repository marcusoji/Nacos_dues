import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { apiClient } from '../../api/client';
import { ApiError } from '../../api/errors';
import { errorText, naira, useData } from '../../lib/useData';
import { useSession, type SessionUser } from '../../lib/useSession';
import { normalizeEmail, normalizeMatric } from '../../lib/text';
import { ConfirmProvider, useConfirm } from '../../components/feedback/ConfirmDialog';
import { NotificationBar } from '../../components/notifications/NotificationBar';
import { useToast } from '../../components/feedback/Toast';
import { PAGE_ROLES } from '../../lib/adminAccess';
import { ReportDocument } from '../../components/print/ReportDocument';
import { AdminVerifyReceiptPage } from './verify-receipt/AdminVerifyReceiptPage';
import { StudentProfileDialog } from './StudentProfileDialog';
import { AddAdminDialog } from './AddAdminDialog';
import { AdminProfileDialog } from './AdminProfileDialog';
import styles from './AdminPages.module.css';
import reportStyles from './Report.module.css';

type Row = Record<string, any>;
type Me = { user: { id: number; role: string; department_id: number | null; department_ids?: number[] } };
const api = (path: string, body?: unknown, method: 'POST' | 'PATCH' | 'DELETE' = 'POST') => apiClient.request(path, { method, body: body ?? {} });
const useMe = () => useSession().data?.user;
const is = (role: string | undefined, ...roles: string[]) => !!role && roles.includes(role);
const kobo = (v: string) => Math.round(Number(v) * 100);
const parseIds = (v: unknown): number[] => Array.isArray(v) ? v.map(Number) : typeof v === 'string' && v ? v.split(',').map(Number) : [];
const departmentIds = (u: Me['user'] | undefined): number[] => u?.department_ids?.length ? u.department_ids : u?.department_id ? [u.department_id] : [];

function useAction(after: () => unknown) {
  const toast = useToast();
  const running = useRef(false);
  const run = async (work: () => Promise<unknown>, successMessage = 'Your changes were saved.') => {
    if (running.current) return;
    running.current = true;
    try { const result = await work(); await after(); toast(typeof result === 'string' ? result : successMessage, 'success'); }
    catch (e) { if (!(e instanceof ApiError)) toast(errorText(e), 'error'); }
    finally { running.current = false; }
  };
  return { run, note: null };
}
const humanize = (v: string) => v.toLowerCase().replaceAll('_', ' ').replace(/^./, (c) => c.toUpperCase());
const STATUS_TONES: Record<string, [string, string]> = {
  ACTIVE: ['is-success', 'Active'], APPROVED: ['is-success', 'Approved'], SUCCESSFUL: ['is-success', 'Successful'],
  CURRENT: ['is-info', 'Current'], DUPLICATE: ['is-info', 'Duplicate'], PENDING: ['is-warning', 'Pending'],
  PENDING_OFFICER: ['is-warning', 'Awaiting officer'], PENDING_DEPT: ['is-warning', 'Awaiting departmental president'],
  PENDING_FACULTY: ['is-warning', 'Awaiting faculty president'], REJECTED: ['is-danger', 'Rejected'],
  FAILED: ['is-danger', 'Failed'], INACTIVE: ['is-neutral', 'Inactive'], RESOLVED: ['is-success', 'Resolved'],
};
function Status({ value }: { value: unknown }) {
  const raw = String(value ?? '').toUpperCase();
  const [tone, label] = STATUS_TONES[raw] ?? ['is-neutral', humanize(raw)];
  return <span className={`status-pill ${tone}`}>{label}</span>;
}
const fmtDateTime = (value: unknown) => { const raw = Number(value); const d = new Date(Number.isFinite(raw) && raw > 1e12 ? raw : String(value ?? '').replace(' ', 'T')); return Number.isNaN(d.getTime()) ? String(value ?? '') : d.toLocaleString('en-NG', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }); };
const fmtDate = (value: unknown) => { const s = String(value ?? ''); const d = new Date(s.length <= 10 ? `${s}T00:00:00` : s.replace(' ', 'T')); return Number.isNaN(d.getTime()) ? s : d.toLocaleDateString('en-NG', { day: '2-digit', month: 'short', year: 'numeric' }); };
const ACTION_LABELS: Record<string, string> = { SESSION_CURRENT: 'Session made current', TWO_FACTOR_RESET: 'Two-factor reset', ADMIN_PROFILE_UPDATED: 'Administrator profile updated' };
const NUMERIC = /(amount|₦|expected|collected|outstanding|students|unpaid|count)/i;
const MONEY_KEYS = new Set(['expected', 'collected', 'outstanding']);

const PAGE_SIZE = 50;
const MOBILE_PAGE_SIZE = 10;
function useTablePageSize() {
  const query = '(max-width: 640px)';
  const [size, setSize] = useState(() => (typeof window !== 'undefined' && window.matchMedia(query).matches ? MOBILE_PAGE_SIZE : PAGE_SIZE));
  useEffect(() => {
    const media = window.matchMedia(query);
    const sync = () => setSize(media.matches ? MOBILE_PAGE_SIZE : PAGE_SIZE);
    media.addEventListener('change', sync);
    return () => media.removeEventListener('change', sync);
  }, []);
  return size;
}

type TableSearch = { label: string; placeholder?: string; text: (r: Row) => string };
function Table({ rows, columns, error, empty = 'Nothing to show yet.', className, search, showPager }: { error?: string; rows?: Row[]; columns: [string, (r: Row) => ReactNode][]; empty?: string; className?: string; search?: TableSearch; showPager?: boolean }) {
  const [query, setQuery] = useState('');
  const sourceRows = rows ?? [];
  const term = query.trim().toLowerCase();
  const allRows = term && search ? sourceRows.filter((r) => search.text(r).toLowerCase().includes(term)) : sourceRows;
  const pageSize = useTablePageSize();
  const pageCount = Math.max(1, Math.ceil(allRows.length / pageSize));
  const [page, setPage] = useState(0);
  const firstRow = allRows[0]?.id ?? allRows[0]?.reference ?? allRows[0]?.created_at ?? '';
  const rowSignature = `${allRows.length}:${firstRow}:${term}`;
  const currentPage = Math.min(page, pageCount - 1);
  const firstVisible = currentPage * pageSize;
  const lastVisible = (currentPage + 1) * pageSize;
  const tableRef = useRef<HTMLDivElement>(null);
  const pageMounted = useRef(false);
  useEffect(() => { setPage(0); }, [rowSignature, pageSize]);
  useEffect(() => {
    tableRef.current?.scrollTo({ top: 0 });
    if (!pageMounted.current) {
      pageMounted.current = true;
      return;
    }
    if (tableRef.current) {
      const top = tableRef.current.getBoundingClientRect().top + window.scrollY - 76;
      window.scrollTo({ top, behavior: 'smooth' });
    }
  }, [currentPage]);
  const emptyMessage = term ? `No matches for “${query.trim()}”.` : empty;
  return <div className={`${styles.tableCard} ${className ?? ''}`}>
    {search && <div className={styles.tableToolbar}>
      <Search value={query} set={setQuery} label={search.label} placeholder={search.placeholder} />
      <div className={styles.tableToolbarMeta} aria-live="polite">
        <span>{term ? `${allRows.length} ${allRows.length === 1 ? 'match' : 'matches'}` : `${sourceRows.length} ${sourceRows.length === 1 ? 'record' : 'records'}`}</span>
        {query && <button type="button" className={styles.clearSearch} onClick={() => setQuery('')}>Clear</button>}
      </div>
    </div>}
    <div ref={tableRef} className={`${styles.tableWrap} ui-table`}>
      <table><thead><tr>{columns.map(([h], i) => <th key={`${h}-${i}`} className={NUMERIC.test(h) ? 'cell-num' : undefined}>{h}</th>)}</tr></thead>
        <tbody>{allRows.length ? allRows.map((r, i) => <tr key={r.id ?? r.reference ?? i} className={i < firstVisible || i >= lastVisible ? styles.printRow : undefined}>{columns.map(([h, cell], j) => {
          const content = cell(r);
          const empty = content === '' || content === null || content === undefined || content === false;
          return <td key={`${h}-${j}`} data-label={h || undefined} data-empty={empty ? 'true' : undefined} className={NUMERIC.test(h) ? 'cell-num' : undefined}>{content}</td>;
        })}</tr>)
          : <tr className={styles.emptyRow}><td colSpan={columns.length} className={styles.emptyCell}><div className="ui-empty" role="status">
            <span className="ui-empty-icon" aria-hidden><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.6"><path d="M7 3h7l5 5v13H7z" /><path d="M14 3v5h5" /><path d="M9.5 13h5M9.5 16h3" /></svg></span>
            <strong>{error ? 'Could not load this list' : rows ? emptyMessage : 'Loading…'}</strong>
            {error && <span>{error}</span>}
          </div></td></tr>}</tbody></table>
    </div>
    {(pageCount > 1 || (!!search && allRows.length > 0) || (showPager && allRows.length > 0)) && <div className={styles.pagination} role="navigation" aria-label="Table pagination">
      <span className={styles.paginationInfo} aria-live="polite">Showing <strong>{currentPage * pageSize + 1}–{Math.min((currentPage + 1) * pageSize, allRows.length)}</strong> of <strong>{allRows.length}</strong></span>
      <div className={styles.paginationActions}>
        <button type="button" disabled={currentPage === 0} onClick={() => setPage(currentPage - 1)}>Previous</button>
        <span className={styles.pageCount}>Page <strong>{currentPage + 1}</strong> of {pageCount}</span>
        <button type="button" disabled={currentPage === pageCount - 1} onClick={() => setPage(currentPage + 1)}>Next</button>
      </div>
    </div>}
  </div>;
}
const cols = (...pairs: [string, string][]): [string, (r: Row) => ReactNode][] => pairs.map(([h, k]) => [h, (r) => {
  const v = r[k];
  if (v === null || v === undefined || v === '') return '';
  if (k === 'status' || k === 'retire_status') return <Status value={v} />;
  if (k === 'created_at') return <span className="cell-muted">{fmtDateTime(v)}</span>;
  if (k === 'paid_on' || k === 'accounting_date' || k === 'paid_at') return fmtDate(v);
  if (k === 'due_naira') return naira(Number(v) * 100);
  if (MONEY_KEYS.has(k)) return naira(Number(v) * 100);
  if (k === 'students' || k === 'unpaid_dues') return <span className="cell-strong">{Number(v).toLocaleString()}</span>;
  if (k === 'full_name' || k === 'department' || k === 'name' || k === 'label') return <span className="cell-strong">{v}</span>;
  if (k === 'matric') return <span className="cell-mono">{v}</span>;
  if (k === 'type') return humanize(String(v));
  return v;
}]);
function Form({ fields, label, onSubmit }: { fields: [name: string, label: string, type?: string | [string, string][]][]; label: string; onSubmit: (v: Record<string, string>) => unknown }) {
  return <form className="ui-form" onSubmit={(e: FormEvent<HTMLFormElement>) => { e.preventDefault(); void onSubmit(Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>); }}>
    {fields.map(([name, text, type]) => <label key={name}>{text} {Array.isArray(type) ? <select name={name}>{type.map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select> : <input name={name} type={type ?? 'text'} step={type === 'number' ? '0.01' : undefined} required autoCapitalize={name === 'matric' ? 'characters' : undefined} onInput={name === 'matric' ? (e) => { e.currentTarget.value = normalizeMatric(e.currentTarget.value); } : name === 'email' || name === 'support_email' ? (e) => { e.currentTarget.value = normalizeEmail(e.currentTarget.value); } : undefined} />}</label>)}<button type="submit">{label}</button></form>;
}
function Decide({ path, run, message = 'This records your decision. Approved items move to the next approval stage or go live.' }: { path: string; run: (w: () => Promise<unknown>) => Promise<unknown> | void; message?: string }) {
  const confirm = useConfirm();
  const working = useRef(false);
  const [active, setActive] = useState<'approve' | 'reject' | null>(null);
  const decide = async (approve: boolean) => {
    if (working.current) return;
    working.current = true;
    setActive(approve ? 'approve' : 'reject');
    try {
      const reason = approve ? '' : await confirm({
        title: 'Reject this item?',
        message: 'The person who submitted it will see your reason. This decision is recorded in the audit log.',
        tone: 'reject',
        confirmLabel: 'Reject',
        input: { label: 'Rejection note (the requester will see this)', required: true, multiline: true, placeholder: 'Explain what needs to change' },
      });
      if (reason === null) return;
      if (approve) {
        const ok = await confirm({
          title: 'Approve this item?',
          message,
          tone: 'approve',
          confirmLabel: 'Approve',
        });
        if (ok === null) return;
      }
      await run(() => api(path, { approve, reason: reason || undefined }));
    } finally {
      working.current = false;
      setActive(null);
    }
  };
  const busy = active !== null;
  return <><button type="button" disabled={busy} onClick={() => void decide(true)}>{active === 'approve' ? 'Approving…' : 'Approve'}</button><button type="button" className="ui-danger" disabled={busy} onClick={() => void decide(false)}>{active === 'reject' ? 'Rejecting…' : 'Reject'}</button></>;
}
const inScope = (me: Me['user'] | undefined, departmentId: number | null, departmentIdList?: unknown) => {
  const mine = departmentIds(me), target = parseIds(departmentIdList).length ? parseIds(departmentIdList) : departmentId ? [departmentId] : [];
  return mine.length ? target.some((d) => mine.includes(d)) : target.length === 0;
};
const canDecide = (me: Me['user'] | undefined, status: string, departmentId: number | null, proposer: number, departmentIdList?: unknown) => {
  if (!me || me.id === proposer) return false;
  const mine = departmentIds(me), target = parseIds(departmentIdList).length ? parseIds(departmentIdList) : departmentId ? [departmentId] : [];
  const overlap = target.some((d) => mine.includes(d));
  return status === 'PENDING_DEPT' ? me.role === 'DEPT_PRESIDENT' && overlap
    : status === 'PENDING_FACULTY' && me.role === 'FACULTY_PRESIDENT';
};
const Exports = ({ path }: { path: string }) => <p className="ui-actions"><a href={`/api/v1/${path}${path.includes('?') ? '&' : '?'}format=csv`}>Export CSV</a> <button type="button" onClick={() => { void api('reports/print-log', { report: path }).finally(() => window.print()); }}>Export PDF</button></p>;
const Header = ({ title, text }: { title: string; text: string }) => <div className="page-header"><h1>{title}</h1><p>{text}</p></div>;
const Search = ({ value, set, label, placeholder = 'Search' }: { value: string; set: (v: string) => void; label: string; placeholder?: string }) => <div className="search-container"><img src="/assets/icons/search.svg" alt="" /><input className="search" type="text" placeholder={placeholder} aria-label={label} value={value} maxLength={120} onChange={(e) => set(e.target.value)} />{value && <button type="button" className="search-clear" aria-label="Clear search" onClick={() => set('')}>×</button>}</div>;
const useSessions = () => useData<{ sessions: Row[] }>('academic-sessions');
const SessionSelect = ({ value, set }: { value: string; set: (v: string) => void }) => { const s = useSessions(); return <select id="report-session" aria-label="Accounting session" value={value} onChange={(e) => set(e.target.value)}><option value="">All sessions</option>{s.data?.sessions.map((x) => <option key={x.id}>{x.label}</option>)}</select>; };
const TRANSACTIONS: [string, (r: Row) => ReactNode][] = [['Paid date', (r) => <span className="cell-muted">{fmtDate(r.accounting_date || r.paid_at || r.created_at)}</span>], ['Student', (r) => <><span className="cell-strong">{r.full_name}</span><span className="cell-sub cell-mono">{r.matric || 'No matric'}</span></>], ['Due', (r) => <span className={styles.transactionDue}><span>{r.due}</span><span className="cell-sub">Due session {r.due_session}{r.legacy ? ' · Legacy receipt' : ''}</span></span>], ['Accounted in', (r) => r.accounting_session ? <span className="cell-strong">{r.accounting_session}</span> : <span className="cell-muted">No recorded session</span>], ...cols(['Method', 'method'], ['Amount (₦)', 'due_naira'], ['Status', 'status'])];

type FilterOption = string | [string, string];
function DepartmentMulti({ value, set, options }: { value: string; set: (v: string) => void; options: FilterOption[] }) {
  const selected = value ? value.split(',').filter(Boolean) : [];
  const choices = options.map((option) => typeof option === 'string' ? [option, option] as [string, string] : option);
  const toggle = (id: string) => set((selected.includes(id) ? selected.filter((item) => item !== id) : [...selected, id]).join(','));
  const summary = selected.length === 0 ? 'All departments' : selected.length === 1 ? choices.find(([id]) => id === selected[0])?.[1] ?? '1 department' : `${selected.length} departments`;
  return <details className={`${reportStyles.field} ${reportStyles.multi}`}>
    <summary><span>Department</span><strong>{summary}</strong></summary>
    <div className={reportStyles.multiMenu} role="group" aria-label="Department">
      <label className={reportStyles.multiAll}><input type="checkbox" checked={selected.length === 0} onChange={() => set('')} /><span>All departments</span></label>
      {choices.map(([id, name]) => <label key={id}><input type="checkbox" checked={selected.includes(id)} onChange={() => toggle(id)} /><span>{name}</span></label>)}
    </div>
  </details>;
}
const DASH_ICONS: Record<string, ReactNode> = {
  students: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><circle cx="9" cy="8" r="3.2"/><path d="M3.5 20v-1.3a5.5 5.5 0 0 1 5.5-5.5 5.5 5.5 0 0 1 5.5 5.5V20"/><path d="M16.2 5.1a3 3 0 0 1 0 5.8M17.3 13.6a5.2 5.2 0 0 1 3.2 4.8V20"/></svg>,
  paid: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="8.4"/><path d="m8.2 12.3 2.5 2.4 5.2-5.2"/></svg>,
  pending: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="8.4"/><path d="M12 7.6v4.9l3.1 1.8"/></svg>,
  payment: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><rect x="3.2" y="6.3" width="17.6" height="11.4" rx="2.2"/><circle cx="12" cy="12" r="2.4"/><path d="M6.6 9.8h.01M17.4 14.2h.01"/></svg>,
  online: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="8.4"/><path d="M3.8 10h16.4M3.8 14h16.4M12 3.6c2.1 2.3 3.2 5.1 3.2 8.4s-1.1 6.1-3.2 8.4c-2.1-2.3-3.2-5.1-3.2-8.4s1.1-6.1 3.2-8.4Z"/></svg>,
  offline: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d="M3.5 9.5 12 4l8.5 5.5"/><path d="M5 10v8.5h14V10"/><path d="M9.5 18.5v-5h5v5"/></svg>,
};
const parseWhen = (value: unknown) => { const raw = Number(value); const d = new Date(Number.isFinite(raw) && raw > 1e12 ? raw : String(value ?? '').replace(' ', 'T')); return Number.isNaN(d.getTime()) ? null : d; };
const dayKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const wholeNaira = (kobo: number) => `₦${Math.round(kobo / 100).toLocaleString('en-NG')}`;
const compactNaira = (kobo: number) => { const amount = kobo / 100; if (amount >= 1e6) return `₦${(amount / 1e6).toFixed(amount % 1e6 ? 1 : 0)}m`; if (amount >= 1e3) return `₦${Math.round(amount / 1e3)}k`; return `₦${Math.round(amount)}`; };
const dailyTotals = (rows: Row[]) => {
  const buckets = new Map<string, number>();
  rows.forEach((r) => { const d = parseWhen(r.accounting_date || r.paid_at || r.created_at); if (d) buckets.set(dayKey(d), (buckets.get(dayKey(d)) ?? 0) + Number(r.due_naira ?? 0) * 100); });
  const today = new Date(); today.setHours(0, 0, 0, 0);
  return Array.from({ length: 30 }, (_, i) => { const d = new Date(today); d.setDate(today.getDate() - (29 - i)); return buckets.get(dayKey(d)) ?? 0; });
};
const smoothLine = (points: [number, number][]) => points.reduce((path, point, i) => {
  if (!i) return `M${point[0].toFixed(1)} ${point[1].toFixed(1)}`;
  const prev = points[i - 1], before = points[i - 2] ?? prev, next = points[i + 1] ?? point;
  const c1x = prev[0] + (point[0] - before[0]) / 6, c1y = prev[1] + (point[1] - before[1]) / 6;
  const c2x = point[0] - (next[0] - prev[0]) / 6, c2y = point[1] - (next[1] - prev[1]) / 6;
  return `${path} C${c1x.toFixed(1)} ${c1y.toFixed(1)} ${c2x.toFixed(1)} ${c2y.toFixed(1)} ${point[0].toFixed(1)} ${point[1].toFixed(1)}`;
}, '');

function LineChart({ data }: { data: number[] }) {
  if (!data.some((value) => value > 0)) return <div className={styles.chartEmpty}>No successful payments in the last 30 days yet.</div>;
  const width = 900, height = 220, pad = { left: 52, right: 12, top: 14, bottom: 28 };
  const innerW = width - pad.left - pad.right, innerH = height - pad.top - pad.bottom;
  const max = Math.max(...data), scale = max || 1;
  const points: [number, number][] = data.map((value, i) => [pad.left + (i / (data.length - 1)) * innerW, pad.top + innerH - (value / scale) * innerH]);
  const line = smoothLine(points);
  const area = `${line} L${(pad.left + innerW).toFixed(1)} ${(pad.top + innerH).toFixed(1)} L${pad.left} ${(pad.top + innerH).toFixed(1)} Z`;
  const ticks = [0, 1 / 3, 2 / 3, 1].map((f) => max * f);
  const xTicks = [0, 5, 10, 15, 20, 25, 29];
  return <svg className={styles.lineChart} viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Daily successful payment collections over the last 30 days">
    <defs><linearGradient id="collectionsFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#1f9e5f" stopOpacity="0.18"/><stop offset="100%" stopColor="#1f9e5f" stopOpacity="0"/></linearGradient></defs>
    {ticks.map((value, i) => { const y = pad.top + innerH - (value / scale) * innerH; return <g key={`y-${i}`}><line x1={pad.left} x2={pad.left + innerW} y1={y} y2={y} className={styles.chartGrid}/><text x={pad.left - 9} y={y + 4} textAnchor="end" className={styles.chartLabel}>{compactNaira(value)}</text></g>; })}
    {xTicks.map((i) => { const x = pad.left + (i / (data.length - 1)) * innerW; return <g key={`x-${i}`}><line x1={x} x2={x} y1={pad.top} y2={pad.top + innerH} className={styles.chartGrid}/><text x={x} y={height - 4} textAnchor="middle" className={styles.chartLabel}>{i + 1}</text></g>; })}
    <path d={area} fill="url(#collectionsFill)"/><path d={line} className={styles.chartLine}/>
    <circle cx={points[points.length - 1][0]} cy={points[points.length - 1][1]} r="3.6" className={styles.chartDot}/>
  </svg>;
}

function Dashboard() {
  const me = useMe();
  const sessions = useSessions();
  const currentSession = sessions.data?.sessions.find((s) => s.is_current)?.label ?? '';
  const scope = currentSession ? `?session=${encodeURIComponent(currentSession)}` : '';
  const ready = !!sessions.data;
  const canListStudents = is(me?.role, 'SUPER_ADMIN', 'FACULTY_PRESIDENT', 'DEPT_PRESIDENT', 'TREASURER', 'FIN_SECRETARY', 'DEPT_ADVISOR', 'FACULTY_ADVISOR');
  const canSeeTransactions = is(me?.role, 'SUPER_ADMIN', 'FACULTY_PRESIDENT', 'DEPT_PRESIDENT', 'TREASURER', 'FIN_SECRETARY', 'FACULTY_ADVISOR');
  const summary = useData<{ rows: Row[] }>(ready ? `reports/summary${scope}` : null);
  const deferrals = useData<{ requests: Row[] }>(is(me?.role, 'SUPER_ADMIN', 'FACULTY_PRESIDENT') ? 'requests' : null);
  const pendingDeferrals = deferrals.data?.requests.filter((r) => r.type === 'DEFER_ADMISSION' && r.status === 'PENDING').length ?? 0;
  const roster = useData<{ rows: Row[] }>(ready && canListStudents ? `reports/students${scope}` : null);
  const since = new Date(Date.now() - 30 * 864e5).toISOString().slice(0, 10);
  const recent = useData<{ rows: Row[] }>(ready && canSeeTransactions ? `reports/transactions?from=${since}${currentSession ? `&session=${encodeURIComponent(currentSession)}` : ''}` : null);
  const paid = recent.data?.rows.filter((r) => r.status === 'SUCCESSFUL') ?? [];
  const departments = summary.data?.rows ?? [];
  const students = roster.data?.rows ?? [];
  const total = (key: string) => departments.reduce((sum, row) => sum + Number(row[key] ?? 0), 0);
  const totalStudents = departments.reduce((sum, row) => sum + Number(row.students ?? 0), 0) || students.length;
  const paidStudents = students.filter((r) => Number(r.unpaid_dues ?? 0) === 0).length;
  const pendingStudents = Math.max(totalStudents - paidStudents, 0);
  const paidTotal = paid.reduce((sum, r) => sum + Number(r.due_naira ?? 0) * 100, 0);
  const byMethod = (method: string) => paid.filter((r) => r.method === method).reduce((sum, r) => sum + Number(r.due_naira ?? 0) * 100, 0);
  const paystack = byMethod('PAYSTACK'), teller = byMethod('TELLER');
  const paystackShare = paidTotal ? Math.round((paystack / paidTotal) * 100) : 0;
  const tellerShare = paidTotal ? 100 - paystackShare : 0;
  const donut = paidTotal ? `conic-gradient(#1f9e5f 0 ${paystackShare}%, #8fd8b0 ${paystackShare}% 100%)` : 'conic-gradient(#e8f0ea 0 100%)';
  const stats = [
    { label: 'Total Students', value: summary.data ? totalStudents.toLocaleString() : '—', icon: 'students', tone: 'students' },
    { label: 'Paid', value: roster.data ? paidStudents.toLocaleString() : '—', icon: 'paid', tone: 'paid' },
    { label: 'Pending', value: roster.data ? pendingStudents.toLocaleString() : '—', icon: 'pending', tone: 'pending' },
    { label: 'Cash collected', value: summary.data ? wholeNaira(total('collected') * 100) : '—', icon: 'payment', tone: 'payment' },
  ];
  const departmentRows = departments.map((r) => ({ name: String(r.department), total: Number(r.expected ?? 0) * 100, paid: Number(r.collected ?? 0) * 100 })).sort((a, b) => b.total - a.total);
  const deptMax = Math.max(...departmentRows.map((r) => Math.max(r.total, r.paid)), 1);
  const error = sessions.error || summary.error || roster.error || recent.error;
  return <div className={styles.dashMain}>
    <div className={styles.dashHeader}><h1 className={styles.dashTitle}>Overview</h1><p className={styles.dashSubtitle}>Cash is grouped by payment date; expected dues by due session.</p></div>
    <NotificationBar audience="admin" />
    {error && <p role="status" className="ui-note">{error}</p>}
    {pendingDeferrals > 0 && <div className="ui-note ui-note-warning"><strong>{pendingDeferrals} deferred admission {pendingDeferrals === 1 ? 'request' : 'requests'} waiting.</strong> Collect and check the signed letter before approving. Approval deactivates the student and keeps their current level. <Link to="/admin/settings">Review in Settings</Link></div>}
    <div className={styles.statGrid}>{stats.map((stat) => <article className={styles.statCard} key={stat.label}><span className={`${styles.statIcon} ${styles[stat.tone]}`}>{DASH_ICONS[stat.icon]}</span><div className={styles.statCopy}><span className={styles.statLabel}>{stat.label}</span><strong className={styles.statValue}>{stat.value}</strong></div></article>)}</div>
    {canSeeTransactions && <div className={styles.dashRow}>
      <section className={`${styles.dashPanel} ${styles.paymentPanel}`}>
        <div><h2 className={styles.panelTitle}>Payment Methods</h2><p className={styles.panelSubtitle}>Successful payments by channel</p></div>
        <div className={styles.donut} style={{ background: donut }} role="img" aria-label={`Paystack ${paystackShare} percent, bank teller ${tellerShare} percent`}/>
        <div className={styles.donutLegend}>
          <div className={styles.legendRow}><span className={`${styles.legendDot} ${styles.legendDotPaystack}`}/><span>Paystack</span><strong className={styles.legendValue}>{wholeNaira(paystack)}</strong></div>
          <div className={styles.legendRow}><span className={`${styles.legendDot} ${styles.legendDotTeller}`}/><span>Bank teller</span><strong className={styles.legendValue}>{wholeNaira(teller)}</strong></div>
        </div>
      </section>
      <section className={`${styles.dashPanel} ${styles.chartPanel}`}>
        <div><h2 className={styles.panelTitle}>Collections — Last 30 Days</h2></div>
        <div className={styles.chartBody}><LineChart data={dailyTotals(paid)}/></div>
        <div className={styles.chartFooter}><strong className={styles.chartTotal}>{wholeNaira(paidTotal)}</strong><span className={styles.chartMeta}>{paid.length} successful {paid.length === 1 ? 'payment' : 'payments'} in the last 30 days</span></div>
      </section>
    </div>}
    <section className={`${styles.dashPanel} ${styles.deptPanel}`}>
      <div><h2 className={styles.panelTitle}>Department Breakdown</h2><p className={styles.panelSubtitle}>Expected dues vs cash collected by department</p></div>
      <div className={styles.deptRows}>{departmentRows.length ? departmentRows.map((r) => <div className={styles.deptRow} key={r.name} role="group" aria-label={`${r.name}: total dues ${wholeNaira(r.total)}, paid ${wholeNaira(r.paid)}`} title={`${r.name}: ${wholeNaira(r.paid)} of ${wholeNaira(r.total)} collected`}>
        <span className={styles.deptName}>{r.name}</span>
        <div className={styles.deptBars}>
          <span className={styles.deptBar}><i className={`${styles.deptFill} ${styles.deptFillTotal}`} style={{ width: `${(r.total / deptMax) * 100}%` }}/></span>
          <span className={styles.deptBar}><i className={`${styles.deptFill} ${styles.deptFillPaid}`} style={{ width: `${(r.paid / deptMax) * 100}%` }}/></span>
        </div>
      </div>) : <div className={styles.chartEmpty}>{summary.data ? 'No department data yet.' : 'Loading…'}</div>}</div>
      <div className={styles.deptAxis}><span/><div className={styles.deptTicks}>{[0, 1 / 4, 2 / 4, 3 / 4, 1].map((f) => <span key={f}>{compactNaira(Math.round(deptMax * f))}</span>)}</div></div>
      <div className={styles.deptLegend}><span><i className={styles.legendDotTotal}/>Expected dues</span><span><i className={styles.legendDotPaid}/>Cash collected</span></div>
    </section>
  </div>;
}
function Students() {
  const [q, setQ] = useState(''); const [level, setLevel] = useState(''); const [department, setDepartment] = useState(''); const [session, setSession] = useState(''); const [showFilters, setShowFilters] = useState(false); const [editingId, setEditingId] = useState<number | null>(null);
  const me = useMe();
  const canEditStudent = is(me?.role, 'SUPER_ADMIN', 'FACULTY_PRESIDENT');
  const departments = useData<{ departments: Row[] }>('departments');
  const sessions = useSessions();
  const canSeeGraduated = is(me?.role, 'SUPER_ADMIN', 'FACULTY_ADVISOR', 'FACULTY_PRESIDENT');
  const graduated = level === 'GRADUATED';
  const path = graduated
    ? `reports/graduates?q=${encodeURIComponent(q)}&department=${encodeURIComponent(department)}&session=${encodeURIComponent(session)}`
    : `reports/students?q=${encodeURIComponent(q)}&level=${level}&department=${encodeURIComponent(department)}&session=${encodeURIComponent(session)}`;
  const d = useData<{ rows: Row[] }>(path); const { note } = useAction(d.reload);
  const departmentLabel = department ? department.split(',').filter(Boolean).map((id) => departments.data?.departments.find((x) => String(x.id) === id)?.name ?? `Department ${id}`).join(', ') : 'All departments';
  const currentSession = sessions.data?.sessions.find((s) => s.is_current)?.label;
  const levelOptions: FilterOption[] = ['100', '200', '300', '400', 'EXT'];
  if (canSeeGraduated) levelOptions.push(['GRADUATED', 'Graduated / past 400']);
  const levelChoices = levelOptions.map((option) => typeof option === 'string' ? [option, option] as [string, string] : option);
  const baseColumns = graduated
    ? cols(['Name', 'full_name'], ['Matric Number', 'matric'], ['Department', 'department'], ['Level', 'level'], ['Last session', 'last_session'], ['Unpaid dues', 'unpaid_dues'])
    : cols(['Name', 'full_name'], ['Matric Number', 'matric'], ['Department', 'department'], ['Level', 'level'], ['Unpaid dues', 'unpaid_dues']);
  const statusColumn: [string, (r: Row) => ReactNode][] = graduated ? [['Status', (r: Row) => <Status value={r.active ? 'ACTIVE' : 'INACTIVE'} />]] : [];
  const actionColumn: [string, (r: Row) => ReactNode] | null = canEditStudent
    ? ['', (r: Row) => <button type="button" className={styles.studentEdit} title="Edit student profile" aria-label={`Edit ${r.full_name}`} onClick={() => setEditingId(Number(r.id))}><img src="/assets/icons/profile-edit.svg" alt="" /></button>]
    : null;
  const columns: [string, (r: Row) => ReactNode][] = [...baseColumns, ...statusColumn, ...(actionColumn ? [actionColumn] : [])];
  return <><section className="students-main"><Header title="Students" text={d.error || (graduated ? 'Past-400 records. These students are not part of the normal student list.' : canSeeGraduated ? 'Registered students. Graduated records are kept separately.' : 'Registered students.')} /><div className="students-print-meta"><span>Academic session</span><strong>{session || 'All sessions'}</strong>{!session && currentSession && <><span>Current</span><strong>{currentSession}</strong></>}<span>Department</span><strong>{departmentLabel}</strong></div><div className="students-container"><div className="student-container-actions"><Search value={q} set={setQ} label="Search students" /><button type="button" className="filter" aria-expanded={showFilters} onClick={() => setShowFilters(!showFilters)}><div><img src="/assets/icons/filter.svg" alt="" /></div><span>Filter</span></button></div>{showFilters && <div className={`${reportStyles.filters} student-filter-panel`}><div className={reportStyles.filterGrid}><label className={reportStyles.field}><span>Level</span><select value={level} onChange={(e) => setLevel(e.target.value)}><option value="">All levels</option>{levelChoices.map(([value, text]) => <option key={value} value={value}>{text}</option>)}</select></label><DepartmentMulti value={department} set={setDepartment} options={departments.data?.departments.map((x) => [String(x.id), x.name] as [string, string]) ?? []} /><label className={reportStyles.field}><span>Academic session</span><select aria-label="Academic session" value={session} onChange={(e) => setSession(e.target.value)}><option value="">All sessions</option>{sessions.data?.sessions.map((x) => <option key={x.id} value={x.label}>{x.label}</option>)}</select></label></div></div>}<Exports path={path} />{note}<Table error={d.error} rows={d.data?.rows} empty={graduated ? 'No graduated students match.' : undefined} columns={columns} /></div></section>
    {editingId !== null && <StudentProfileDialog studentId={editingId} departments={(departments.data?.departments ?? []) as { id: number; name: string }[]} onClose={() => setEditingId(null)} onSaved={d.reload} />}</>;
}
function Transactions() {
  const me = useMe(); const [q, setQ] = useState(''); const [status, setStatus] = useState(''); const [showFilters, setShowFilters] = useState(false); const [checkingRef, setCheckingRef] = useState<string | null>(null);
  const [f, setF] = useState({ session: '', department: '', due: '', from: '2000-01-01', to: '2999-12-31' }); const departments = useData<{ departments: Row[] }>('departments');
  const path = `reports/transactions?q=${encodeURIComponent(q)}&${new URLSearchParams(f)}`;
  const d = useData<{ rows: Row[] }>(path); const { run, note } = useAction(d.reload);
  const visibleRows = d.data?.rows.filter((r) => !status || r.status === status) ?? [];
  const confirm = useConfirm();
  const check = async (r: Row) => {
    if (checkingRef) return;
    setCheckingRef(r.reference);
    try {
      const ok = await confirm({
        title: 'Check this payment?',
        message: <>Ask Paystack for the final status of <strong>{r.reference}</strong>. A successful check creates the receipt automatically.</>,
        tone: 'edit',
        confirmLabel: 'Check payment',
      });
      if (ok !== null) await run(async () => {
        const result = await api(`payments/${r.reference}/check`) as { status: string };
        return result.status === 'SUCCESSFUL' ? 'Payment confirmed.' : `Payment is ${result.status.toLowerCase()}.`;
      });
    } finally {
      setCheckingRef(null);
    }
  };
  const refund = async (r: Row) => {
    const second = r.status === 'DUPLICATE';
    const letter = await confirm({
      title: second ? 'Mark this second payment refunded?' : 'Refund this successful payment?',
      message: second
        ? <>This records that <strong>{naira(r.due_naira * 100)}</strong> was returned from the account that received the second payment. It does not move money.</>
        : <>This cancels the receipt for <strong>{naira(r.due_naira * 100)}</strong>, puts the due back into outstanding, and removes the cash from reports. It does not move money.</>,
      tone: 'danger',
      confirmLabel: 'Mark refunded',
      input: { label: 'Student’s letter reference or date', required: true, placeholder: 'e.g. Refund letter dated 12 Dec 2026' },
    });
    if (letter !== null) run(() => api(`payments/${r.reference}/refunded`, { letter }), 'Refund recorded.');
  };
  return <section className="transaction-main">
    <Header title="Transactions" text={d.error || 'All payments in your scope. Cash session is when the money was paid; the due session is shown under each due.'} />
    <div className="transaction-section">
      <div className="student-container-actions">
        <Search value={q} set={setQ} label="Search transactions" placeholder="Search reference, student or due" />
        <button type="button" className="filter" aria-expanded={showFilters} onClick={() => setShowFilters(!showFilters)}><div><img src="/assets/icons/filter.svg" alt="" /></div><span>Filter</span></button>
      </div>
      {showFilters && <div className="ui-filters transaction-filter-panel">
        <label><span>Status</span><select aria-label="Status" value={status} onChange={(e) => setStatus(e.target.value)}><option value="">All</option>{['PENDING', 'SUCCESSFUL', 'FAILED', 'DUPLICATE'].map((s) => <option key={s} value={s}>{humanize(s)}</option>)}</select></label>
        <label><span>Accounted in session</span><SessionSelect value={f.session} set={(session) => setF({ ...f, session })} /></label>
        <label><span>Department</span><select aria-label="Department" value={f.department} onChange={(e) => setF({ ...f, department: e.target.value })}><option value="">All departments</option>{departments.data?.departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select></label>
        <label><span>Due</span><input aria-label="Due name" placeholder="Due" value={f.due} onChange={(e) => setF({ ...f, due: e.target.value })} /></label>
        {(['from', 'to'] as const).map((k) => <label key={k}><span>{k === 'from' ? 'From' : 'To'}</span><input type="date" value={f[k] === (k === 'from' ? '2000-01-01' : '2999-12-31') ? '' : f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value || (k === 'from' ? '2000-01-01' : '2999-12-31') })} /></label>)}
      </div>}
      <Exports path={path} />
      <p className="ui-toolbar-meta">Showing <strong>{visibleRows.length}</strong> payments</p>
      {note}
      <div className="transaction-container"><Table error={d.error} rows={visibleRows} columns={[...TRANSACTIONS, ['Action', (r) => <>{r.status === 'PENDING' && is(me?.role, 'SUPER_ADMIN', 'TREASURER', 'FIN_SECRETARY') && <button type="button" className={styles.checkButton} disabled={checkingRef !== null} aria-busy={checkingRef === r.reference} onClick={() => void check(r)}>{checkingRef === r.reference ? <><span className="ui-spinner" aria-hidden /> Checking…</> : 'Check'}</button>}{(r.status === 'DUPLICATE' || r.status === 'SUCCESSFUL') && is(me?.role, 'SUPER_ADMIN', 'TREASURER', 'FIN_SECRETARY') && <button type="button" onClick={() => void refund(r)}>Refund</button>}</>]]} /></div>
    </div>
  </section>;
}
function BankPayments() {
  const me = useMe(); const [q, setQ] = useState(''); const [status, setStatus] = useState('PENDING');
  const d = useData<{ requests: Row[] }>('teller-requests'); const { run, note } = useAction(d.reload);
  const rows = d.data?.requests.filter((r) => (!status || r.status === status) && `${r.full_name} ${r.matric} ${r.teller_number} ${r.legacy_session ?? ''}`.toLowerCase().includes(q.toLowerCase()));
  return <section className="bank-payments-main"><Header title="Bank Payments" text={d.error || "Tellers for payments made at the bank. Approve only after checking the bank record."} /><div className="bank-payments-body"><div className="bank-payment-status"><Search value={q} set={setQ} label="Search bank payments" placeholder="Search name, matric or teller" /><div className="bank-payment-status-select"><label htmlFor="bank-payment-status">Status:</label><select id="bank-payment-status" className="ui-select" value={status} onChange={(e) => setStatus(e.target.value)}><option value="">All</option><option value="PENDING">Pending</option><option value="APPROVED">Approved</option><option value="REJECTED">Rejected</option></select></div></div>{note}<div className="bank-payment-students-status"><Table error={d.error} rows={rows} showPager columns={[
      ['Student', (r) => <><span className="cell-strong">{r.full_name}</span><span className="cell-sub">{r.matric ?? 'No matric yet'}</span></>],
      ['Due', (r) => <span className={styles.transactionDue}><span>{r.due}</span><span className="cell-sub">{r.session}{r.legacy ? ' · Legacy receipt' : ''}{r.accounting_session && r.accounting_session !== r.session ? ` · Cash ${r.accounting_session}` : ''}</span>{r.notes && <span className="cell-sub">Note: {r.notes}</span>}</span>],
      ['Bank / teller', (r) => <><span>{r.bank}</span><span className="cell-sub">{r.teller_number} · {fmtDate(r.paid_on)}</span></>],
      ['Amount', (r) => naira(r.amount_kobo)],
      ['Status', (r) => <Status value={r.status} />],
      ['Action', (r) => <div className="ui-actions"><a href={`/api/v1/teller-requests/${r.id}/photo`} target="_blank" rel="noreferrer">View slip</a>{r.status === 'PENDING' && is(me?.role, 'TREASURER', 'FIN_SECRETARY') && <Decide path={`teller-requests/${r.id}/decision`} run={run} />}</div>],
    ]} /></div></div></section>;
}
function Report() {
  const [f, setF] = useState({ session: '', level: '', department: '', due: '' });
  const departments = useData<{ departments: Row[] }>('departments');
  const dues = useData<{ dues: Row[] }>('dues');
  const query = String(new URLSearchParams(f));
  const summaryPath = `reports/summary?${query}`;
  const studentsPath = `reports/students?${query}`;
  const summary = useData<{ rows: Row[] }>(summaryPath);
  const students = useData<{ rows: Row[] }>(studentsPath);
  const rows = summary.data?.rows ?? [];
  const sum = (key: string) => rows.reduce((total, row) => total + Number(row[key] ?? 0), 0);
  const expected = sum('expected');
  const collected = sum('collected');
  const online = sum('online');
  const offline = sum('offline');
  const selectedDepartments = f.department ? f.department.split(',').filter(Boolean) : [];
  const departmentLabel = selectedDepartments.length ? selectedDepartments.map((id) => departments.data?.departments.find((d) => String(d.id) === id)?.name ?? 'Unknown department').join(', ') : 'All departments';
  const sessionLabel = f.session || 'All sessions';
  const levelLabel = f.level ? `Level ${f.level}` : 'All levels';
  const dueLabel = f.due || 'All dues';
  const select = (key: keyof typeof f, label: string, options: [string, string][]) => <label className={reportStyles.field} key={key}><span>{label}</span><select value={f[key]} onChange={(e) => setF({ ...f, [key]: e.target.value })}><option value="">All</option>{options.map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select></label>;
  const summaryCsv = `/api/v1/${summaryPath}${summaryPath.includes('?') ? '&' : '?'}format=csv`;
  return <main className="report-main">
    <div className={`report-screen ${reportStyles.screen}`}>
      <div className={reportStyles.hero}>
        <div><h1>Report</h1><p className={reportStyles.heroText}>Paid/unpaid status follows the due session. Cash totals follow the payment date; legacy receipts count as cash only.</p></div>
        <label className={reportStyles.sessionBox}><span>Cash session</span><SessionSelect value={f.session} set={(session) => setF({ ...f, session })} /></label>
      </div>

      <section className={reportStyles.filters} aria-label="Report filters">
        <div className={reportStyles.filterGrid}>
          {select('level', 'Level', ['100', '200', '300', '400', 'EXT'].map((l) => [l, l]))}
          <DepartmentMulti value={f.department} set={(department) => setF({ ...f, department })} options={departments.data?.departments.map((d) => [String(d.id), d.name] as [string, string]) ?? []} />
          {select('due', 'Due', [...new Set(dues.data?.dues.map((d) => d.name as string))].map((n) => [n, n]))}
        </div>
        <button type="button" className={reportStyles.reset} onClick={() => setF({ session: '', level: '', department: '', due: '' })}>Reset filters</button>
      </section>

      <section className={reportStyles.metrics} aria-label="Report totals">
        <article className={reportStyles.metric}><span className={reportStyles.metricIcon}>{DASH_ICONS.payment}</span><div className={reportStyles.metricCopy}><span>Expected dues</span><strong>{wholeNaira(expected * 100)}</strong></div></article>
        <article className={reportStyles.metric}><span className={reportStyles.metricIcon}>{DASH_ICONS.paid}</span><div className={reportStyles.metricCopy}><span>Cash collected</span><strong>{wholeNaira(collected * 100)}</strong></div></article>
        <article className={reportStyles.metric}><span className={reportStyles.metricIcon}>{DASH_ICONS.online}</span><div className={reportStyles.metricCopy}><span>Online cash</span><strong>{wholeNaira(online * 100)}</strong></div></article>
        <article className={reportStyles.metric}><span className={reportStyles.metricIcon}>{DASH_ICONS.offline}</span><div className={reportStyles.metricCopy}><span>Bank/teller cash</span><strong>{wholeNaira(offline * 100)}</strong></div></article>
      </section>

      <section className={reportStyles.panel}>
        <div className={reportStyles.panelHead}>
          <div><h2>Student information</h2><p>Expected dues by due session, alongside cash collected by payment date.</p></div>
          <a className={reportStyles.textLink} href={summaryCsv}>Summary CSV</a>
        </div>
        <SummaryTable rows={rows} error={summary.error} />
      </section>

      <section className={reportStyles.panel}>
        <div className={reportStyles.panelHead}>
          <div><h2>Student list</h2><p>Every student in the selected scope with their paid or unpaid status.</p></div>
          <div className={reportStyles.exports}><Exports path={studentsPath} /></div>
        </div>
        <StudentRegister rows={students.data?.rows} error={students.error} />
      </section>
    </div>
    <ReportDocument summary={rows} students={students.data?.rows ?? []} filters={[['Cash session', sessionLabel], ['Level', levelLabel], ['Department', departmentLabel], ['Due', dueLabel]]} session={sessionLabel} />
  </main>;
}
function SummaryTable({ rows, error }: { rows: Row[]; error?: string }) {
  if (error) return <p role="status" className="ui-note ui-note-error">{error}</p>;
  if (!rows.length) return <div className={reportStyles.empty} role="status">No records match these filters.</div>;
  const total = (key: string) => rows.reduce((sum, row) => sum + Number(row[key] ?? 0), 0);
  const money = (key: string) => naira(total(key) * 100);
  return <div className={reportStyles.tableWrap}><table className={reportStyles.table}>
    <thead><tr><th>Department</th><th className={reportStyles.num}>Students</th><th className={reportStyles.num}>Expected</th><th className={reportStyles.num}>Cash collected</th><th className={reportStyles.num}>Outstanding</th></tr></thead>
    <tbody>
      <tr className={reportStyles.allRow}>
        <td data-label="Department" className={reportStyles.dept}>All</td>
        <td data-label="Students" className={reportStyles.num}>{total('students').toLocaleString('en-NG')}</td>
        <td data-label="Expected" className={reportStyles.num}>{money('expected')}</td>
        <td data-label="Cash collected" className={reportStyles.num}>{money('collected')}</td>
        <td data-label="Outstanding" className={`${reportStyles.num} ${total('outstanding') > 0 ? reportStyles.owed : ''}`}>{money('outstanding')}</td>
      </tr>
      {rows.map((row) => <tr key={String(row.department)}>
        <td data-label="Department" className={reportStyles.dept}>{String(row.department ?? '—')}</td>
        <td data-label="Students" className={reportStyles.num}>{Number(row.students ?? 0).toLocaleString('en-NG')}</td>
        <td data-label="Expected" className={reportStyles.num}>{naira(Number(row.expected ?? 0) * 100)}</td>
        <td data-label="Cash collected" className={reportStyles.num}>{naira(Number(row.collected ?? 0) * 100)}</td>
        <td data-label="Outstanding" className={`${reportStyles.num} ${Number(row.outstanding ?? 0) > 0 ? reportStyles.owed : ''}`}>{naira(Number(row.outstanding ?? 0) * 100)}</td>
      </tr>)}
    </tbody>
  </table></div>;
}
function StudentRegister({ rows, error }: { rows?: Row[]; error?: string }) {
  const PAGE = 12;
  const allRows = rows ?? [];
  const pageCount = Math.max(1, Math.ceil(allRows.length / PAGE));
  const [page, setPage] = useState(0);
  const current = Math.min(page, pageCount - 1);
  const visible = allRows.slice(current * PAGE, (current + 1) * PAGE);
  if (error) return <p role="status" className="ui-note ui-note-error">{error}</p>;
  if (!rows) return <p className={reportStyles.empty} role="status">Loading students…</p>;
  if (!allRows.length) return <div className={reportStyles.empty} role="status">No students match these filters.</div>;
  return <>
    <div className={reportStyles.studentList}>
      {visible.map((student) => {
        const owing = Number(student.unpaid_dues ?? 0);
        return <article className={reportStyles.studentCard} key={String(student.id ?? student.matric)}>
          <div className={reportStyles.studentIdentity}><strong>{String(student.full_name ?? '—')}</strong><span>{student.matric ? String(student.matric) : 'Matric not added'}</span></div>
          <div className={reportStyles.studentCourse}><span>{String(student.department ?? '—')}</span></div>
          <span className={`status-pill ${owing ? 'is-danger' : 'is-success'}`}>{owing ? 'Not paid' : 'Paid'}</span>
        </article>;
      })}
    </div>
    {pageCount > 1 && <div className={reportStyles.pager} role="navigation" aria-label="Student list pagination">
      <span>Showing <strong>{current * PAGE + 1}–{Math.min((current + 1) * PAGE, allRows.length)}</strong> of <strong>{allRows.length}</strong> students</span>
      <div><button type="button" disabled={current === 0} onClick={() => setPage(current - 1)}>Previous</button><span>Page <strong>{current + 1}</strong> of {pageCount}</span><button type="button" disabled={current === pageCount - 1} onClick={() => setPage(current + 1)}>Next</button></div>
    </div>}
  </>;
}

function DueForm({ sessions, accounts, run, me }: { sessions: Row[]; accounts: Row[]; run: (w: () => Promise<unknown>) => void; me: Me['user'] | undefined }) {
  const departments = useData<{ departments: Row[] }>('departments');
  const allowed = departmentIds(me);
  const facultyOfficer = is(me?.role, 'TREASURER', 'FIN_SECRETARY') && !allowed.length;
  const options = allowed.length ? (departments.data?.departments ?? []).filter((d) => allowed.includes(d.id)) : departments.data?.departments ?? [];
  const accountOptions = accounts.filter((a) => me?.role === 'SUPER_ADMIN' ? true : facultyOfficer ? a.department_id === null : a.department_id !== null && allowed.includes(a.department_id));
  const confirm = useConfirm();
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const account = accounts.find((a) => a.id === Number(f.get('accountId')));
    const body = { name: f.get('name'), amountKobo: kobo(String(f.get('amount'))), sessionId: Number(f.get('sessionId')), accountId: account?.id, departmentId: account?.department_id ?? null, departmentIds: facultyOfficer ? [] : f.getAll('departments').map(Number), levels: f.getAll('levels'), deadline: f.get('deadline') || undefined };
    const session = sessions.find((s) => s.id === body.sessionId);
    const ok = await confirm({ title: 'Add this due?', message: <>Add <strong>{String(body.name)}</strong> for {session?.label ?? 'the selected session'}. {session?.is_current ? 'It will go through the normal approval steps before students can pay it.' : 'This is an earlier session, so students request it individually and its payments do not count toward current totals.'}</>, tone: 'edit', confirmLabel: 'Add due' });
    if (ok !== null) run(() => api('dues', body));
  };
  return <form className="ui-form" onSubmit={submit}>
    <label>Name <input name="name" required /></label><label>Amount (₦) <input name="amount" type="number" step="0.01" required /></label>
    <label>Session <select name="sessionId">{sessions.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}</select></label><label>Account <select name="accountId">{accountOptions.map((a) => <option key={a.id} value={a.id}>{a.label}</option>)}</select></label>
    <label>Deadline (optional) <input name="deadline" type="date" /></label>
    {!facultyOfficer && <fieldset><legend>Departments (none ticked means all your departments. Tick two or more for a merged due, which needs departmental then faculty approval.)</legend>{options.map((d) => <label key={d.id}><input type="checkbox" name="departments" value={d.id} />{d.name}</label>)}</fieldset>}
    <fieldset><legend>Levels (none ticked means all)</legend>{['100', '200', '300', '400', 'EXT'].map((l) => <label key={l}><input type="checkbox" name="levels" value={l} />{l}</label>)}</fieldset>
    <button type="submit">Save due</button></form>;
}
function DueDetails({ due, me, accounts, run }: { due: Row; me: Me['user'] | undefined; accounts: Row[]; run: (w: () => Promise<unknown>) => void }) {
  const [open, setOpen] = useState(false);
  const confirm = useConfirm();
  const ids = parseIds(due.department_ids);
  const targetIds = ids.length ? ids : due.department_id ? [Number(due.department_id)] : [];
  const mine = departmentIds(me);
  const usable = accounts.filter((a) => a.status === 'ACTIVE' && (me?.role === 'SUPER_ADMIN'
    ? !a.department_id || targetIds.includes(Number(a.department_id))
    : mine.length ? a.department_id !== null && targetIds.includes(Number(a.department_id)) : a.department_id === null));
  return <><button type="button" aria-expanded={open} onClick={() => setOpen(!open)}>Edit details</button>{open && <form className="ui-form" onSubmit={async (e) => { e.preventDefault(); const f = new FormData(e.currentTarget);
    const change: Row = {}; const name = String(f.get('name')); const deadline = String(f.get('deadline')) || null; const accountId = Number(f.get('accountId'));
    if (name !== due.name) change.name = name; if (deadline !== due.deadline) change.deadline = deadline; if (accountId !== due.account_id) change.accountId = accountId;
    if (!Object.keys(change).length) return;
    const ok = await confirm({
      title: 'Send these changes for approval?',
      message: <>The changes to <strong>{due.name}</strong> will not go live until the approval steps are complete.</>,
      tone: 'edit',
      confirmLabel: 'Send for approval',
    });
    if (ok !== null) run(async () => { await api(`dues/${due.id}/edits`, change); setOpen(false); }); }}>
    <label>Name <input name="name" defaultValue={due.name} required /></label><label>Deadline <input name="deadline" type="date" defaultValue={due.deadline ?? ''} /></label>
    <label>Account <select name="accountId" defaultValue={due.account_id}>{usable.map((a) => <option key={a.id} value={a.id}>{a.label}</option>)}</select></label><button type="submit">Send for approval</button></form>}</>;
}
function TwoFactor({ run }: { run: (w: () => Promise<unknown>) => void }) {
  const me = useSession(); const [key, setKey] = useState('');
  return <><button type="button" className="two-fa-set-up" disabled={!me.data || me.data.user.two_factor} onClick={() => run(async () => setKey((await apiClient.request<{ key: string }>('auth/two-factor/setup', { method: 'POST', body: {} })).key))}>{me.data?.user.two_factor ? 'Two factor authentication is on' : 'Set up two factor authentication'}</button>
    {key && !me.data?.user.two_factor && <><p>In your authenticator app, add this key: <code>{key}</code></p><Form label="Confirm" fields={[['code', '6 digit code']]} onSubmit={(v) => run(async () => { await api('auth/two-factor/confirm', v); await me.reload(); })} /></>}</>;
}
function DueActions({ due, me, proposer, accounts, run }: { due: Row; me: Me['user'] | undefined; proposer: boolean; accounts: Row[]; run: (w: () => Promise<unknown>) => void }) {
  const confirm = useConfirm();
  const editable = (me?.role === 'SUPER_ADMIN' || (proposer && inScope(me, due.department_id, due.department_ids))) && is(due.status, 'ACTIVE', 'INACTIVE');
  const decidable = canDecide(me, due.status, due.department_id, due.proposed_by, due.department_ids);
  if (!editable && !decidable) return null;
  const changeAmount = async () => {
    const value = await confirm({
      title: 'Change this due amount?',
      message: <>The new amount for <strong>{due.name}</strong> is sent for approval before it affects students.</>,
      tone: 'edit',
      confirmLabel: 'Send change',
      input: { label: 'New amount in naira', initial: String(Number(due.amount_kobo) / 100), required: true, type: 'number' },
    });
    if (value !== null) run(() => api(`dues/${due.id}/edits`, { amountKobo: kobo(value) }));
  };
  const changeMaintenance = async () => {
    const value = await confirm({
      title: 'Set the maintenance fee?',
      message: <>This maintenance fee applies to <strong>{due.name}</strong>. The faculty president must approve it before it goes live.</>,
      tone: 'edit',
      confirmLabel: 'Send fee',
      input: { label: 'Maintenance fee in naira', initial: String(Number(due.maintenance_override_kobo ?? 0) / 100), required: true, type: 'number' },
    });
    if (value !== null) run(() => api(`dues/${due.id}/edits`, { maintenanceKobo: kobo(value) }));
  };
  const toggleActive = async () => {
    const deactivate = due.status === 'ACTIVE';
    const ok = await confirm({
      title: `${deactivate ? 'Deactivate' : 'Reactivate'} this due?`,
      message: deactivate ? <>Students will no longer be able to pay <strong>{due.name}</strong>.</> : <>Students in scope can pay <strong>{due.name}</strong> again.</>,
      tone: deactivate ? 'danger' : 'approve',
      confirmLabel: deactivate ? 'Deactivate' : 'Reactivate',
    });
    if (ok !== null) run(() => api(`dues/${due.id}/edits`, { active: !deactivate }));
  };
  return <details className="due-manage"><summary aria-label={`Manage ${due.name}`}>Manage</summary><div className="due-actions">
    {decidable && <Decide path={`dues/${due.id}/decision`} run={run} />}
    {editable && <>
      <button type="button" onClick={() => void changeAmount()}>Change amount</button>
      <DueDetails due={due} me={me} accounts={accounts} run={run} />
      {me?.role === 'SUPER_ADMIN' && <button type="button" onClick={() => void changeMaintenance()}>Set maintenance fee</button>}
      <button type="button" onClick={() => void toggleActive()}>{due.status === 'ACTIVE' ? 'Deactivate' : 'Reactivate'}</button>
    </>}
  </div></details>;
}

function DuesAndSessions() {
  const me = useMe(); const sessions = useSessions(); const [adding, setAdding] = useState(false); const [showAll, setShowAll] = useState(false); const confirm = useConfirm();
  const dues = useData<{ dues: Row[]; pendingEdits: Row[] }>('dues');
  const sessionEdits = useData<{ edits: Row[] }>(is(me?.role, 'SUPER_ADMIN', 'FACULTY_PRESIDENT') ? 'session-edits' : null);
  const proposer = is(me?.role, 'TREASURER', 'FIN_SECRETARY');
  const canRetireAccount = (r: Row) => proposer && r.status === 'ACTIVE' && !r.retire_status
    && (departmentIds(me).length ? r.department_id !== null && departmentIds(me).includes(Number(r.department_id)) : r.department_id === null);
  const canProposeDues = proposer || me?.role === 'SUPER_ADMIN';
  const canViewAccounts = !!me && me.role !== 'DEPT_ADVISOR';
  const accounts = useData<{ accounts: Row[] }>(canViewAccounts ? 'payout-accounts' : null); const banks = useData<{ banks: Row[] }>(proposer ? 'banks' : null);
  const carry = useData<{ from: Row | null; to: Row | null; dues: Row[] }>(canProposeDues ? 'dues/carry-forward' : null);
  const { run, note } = useAction(() => Promise.all([sessions.reload(), dues.reload(), accounts.reload(), sessionEdits.reload(), carry.reload()]));
  const active = accounts.data?.accounts.filter((a) => a.status === 'ACTIVE') ?? [];
  const current = sessions.data?.sessions.find((s) => s.is_current);
  const allDues = dues.data?.dues ?? [];
  const visibleDues = showAll || !current ? allDues : allDues.filter((d) => d.session_id === current.id);
  const otherSessions = current ? allDues.filter((d) => d.session_id !== current.id).length : 0;
  const editSession = async (r: Row) => {
    const faculty = me?.role === 'FACULTY_PRESIDENT';
    const label = await confirm({
      title: faculty ? 'Change the current session label?' : 'Request a session label change?',
      message: faculty
        ? <>As faculty president, this takes effect immediately and changes the label on every due, receipt and report that uses <strong>{r.label}</strong>.</>
        : <>This sends the new label to the faculty president for approval. Once approved, it changes the label on every due, receipt and report that uses <strong>{r.label}</strong>.</>,
      tone: 'edit',
      confirmLabel: faculty ? 'Save label' : 'Send for approval',
      input: { label: 'Session label', initial: r.label, required: true, placeholder: '2026/2027' },
    });
    if (label !== null) run(() => api(`academic-sessions/${r.id}/edits`, { label: label.trim() }));
  };
  return <section className="dues-and-session-main"><Header title="Dues and Session" text="Configure what students owe, and which academic session is active." />{note}<div className="dues-and-session-container">
    <div className="dues-and-session-card"><div className="dues-and-session-card-header"><h2>Academic Sessions</h2><p>Only one session is &quot;current&quot; at a time. The current label can only change with faculty president approval. Creating a future session copies the current dues as pending proposals.</p></div><div className="dues-and-session-card-info">{sessions.error && <p role="status" className="ui-note">{sessions.error}</p>}<div className="session-list">{sessions.data?.sessions.map((r) => {
      const pending = sessionEdits.data?.edits.find((e) => e.session_id === r.id);
      return <div className="academic-sessions-date" key={r.id}>
      <div className="academic-sessions-date-left"><div><img src={`/assets/icons/date-${r.is_current ? 'active' : 'inactive'}-icon.svg`} alt="" /></div><div className="session-copy"><p>{r.label}</p><span className="session-note">{r.is_current ? 'Current session' : r.promoted_at ? `Promoted ${fmtDate(r.promoted_at)}` : 'Not started yet'}</span></div></div>
      <div className="session-actions">
        {r.is_current ? <span className="current">Current</span> : !r.promoted_at && is(me?.role, 'SUPER_ADMIN', 'FACULTY_PRESIDENT') && <button type="button" className="make-current" onClick={() => void (async () => { const ok = await confirm({ title: `Make ${r.label} current?`, message: 'Students move up a level and this cannot be undone. Dues carried into this session stay pending until approved. Only do this when the new session has officially started.', tone: 'danger', confirmLabel: 'Make current' }); if (ok !== null) run(() => api(`academic-sessions/${r.id}/current`, { confirm: true })); })()}>Make Current</button>}
        {!!r.is_current && is(me?.role, 'SUPER_ADMIN', 'FACULTY_PRESIDENT') && !pending && <button type="button" className="edit-session" onClick={() => void editSession(r)}>Edit</button>}
        {pending && <div className="session-pending"><Status value="PENDING_FACULTY" /><span className="session-pending-copy">{pending.previous_label} → {pending.proposed_label}</span>{me?.role === 'FACULTY_PRESIDENT' && <Decide path={`session-edits/${pending.id}/decision`} run={run} message="This updates the current academic session label everywhere it is used." />}</div>}
      </div>
    </div>;
    })}</div>
      {is(me?.role, 'SUPER_ADMIN', 'FACULTY_PRESIDENT') && <Form label="Add session" fields={[['label', 'Session (2026/2027)']]} onSubmit={(v) => run(() => api('academic-sessions', v))} />}</div></div>
    <div className="dues-and-session-card"><div className="dues-and-session-card-header-top"><div className="dues-and-session-card-header"><h2>Dues</h2><p>{showAll || !current ? 'Every session\'s dues, including drafts and approvals' : `Only dues for the current session (${current.label}) are visible`}</p></div><div className="dues-head-actions">{!!otherSessions && <button type="button" className="dues-filter" aria-pressed={showAll} onClick={() => setShowAll(!showAll)}>{showAll ? 'Show current only' : `Show older dues (${otherSessions})`}</button>}{canProposeDues && <button type="button" onClick={() => setAdding(!adding)}>Add Dues</button>}</div></div><div className="dues-and-session-card-info">
      {dues.error ? <p role="status" className="ui-note">{dues.error}</p> : visibleDues.length ? visibleDues.map((r) => <div className="dues-date" key={r.id}>
        <div className="dues-left"><div><img src={`/assets/icons/${r.status === 'ACTIVE' ? 'wallet-active-icon.svg' : 'wallet-inactive.svg'}`} alt="" /></div><div className="due-copy"><p className="due-name">{r.name}</p><div className="due-meta"><Status value={r.status} />{r.session_label && <span>{r.session_label}</span>}{r.reason && <span>{r.reason}</span>}{r.deadline && <span>Due {fmtDate(r.deadline)}</span>}</div></div></div>
        <div className="due-right"><p className="dues-amount">{naira(r.amount_kobo)}</p><DueActions due={r} me={me} proposer={proposer} accounts={accounts.data?.accounts ?? []} run={run} /></div>
      </div>) : <p className="ui-note" role="status">No dues {current && !showAll ? `for ${current.label}` : 'yet'}. Add one to get started.</p>}
      {!!carry.data?.dues.length && <CarryForward key={`${carry.data.from?.id}-${carry.data.dues.map((d) => d.id).join(',')}`} data={carry.data} run={run} />}
      {!!dues.data?.pendingEdits.length && <div className="pending-changes"><h3>Pending due changes</h3><p className="pending-changes-help">A proposed edit does not change the due until the applicable president approves it. Advisors can follow progress here.</p><Table error={dues.error} rows={dues.data.pendingEdits} search={{ label: 'Search pending due changes', placeholder: 'Search due, officer or stage', text: (r) => `${r.due_name ?? ''} ${r.proposed_by_name ?? ''} ${r.status ?? ''} ${r.session_label ?? ''} ${r.changes ?? ''} ${r.due_id ?? ''}` }} columns={[['Due', (r) => <span className="pending-change-due"><strong>{r.due_name}</strong><small>{r.session_label}{r.due_status ? ` · ${r.due_status === 'ACTIVE' ? 'Active' : 'Inactive'}` : ''} · #{r.due_id}</small></span>], ['Requested by', (r) => <span className="cell-strong">{r.proposed_by_name || `Admin #${r.proposed_by}`}</span>], ['What will change', (r) => <PendingChanges raw={r.changes} row={r} accounts={accounts.data?.accounts ?? []} />], ['Waiting on', (r) => <span className="pending-stage"><Status value={r.status} /><small>{stageHelp(r.status)}</small></span>], ['', (r) => canDecide(me, r.status, r.department_id, r.proposed_by, r.department_ids) && <Decide path={`due-edits/${r.id}/decision`} run={run} />]]} /></div>}
      {adding && <DueForm sessions={sessions.data?.sessions ?? []} accounts={active} run={run} me={me} />}</div></div>
    {canViewAccounts && <div className="dues-and-session-card"><div className="dues-and-session-card-header"><h2>Payout Accounts</h2><p>Where each due is paid</p></div><div className="dues-and-session-card-info"><Table error={accounts.error} rows={accounts.data?.accounts} search={{ label: 'Search payout accounts', placeholder: 'Search label, bank or account number', text: (r) => `${r.label ?? ''} ${r.account_name ?? ''} ${r.account_number ?? ''} ${r.status ?? ''} ${r.retire_status ?? ''} ${r.reason ?? ''}` }} columns={[['Label', (r) => <span className="payout-label"><span className="payout-icon" aria-hidden>{DASH_ICONS.payment}</span>{r.label}</span>], ...cols(['Name', 'account_name'], ['Number', 'account_number'], ['Status', 'status'], ['Retiring', 'retire_status'], ['Reason', 'reason']), ['', (r) => <>{canDecide(me, r.status, r.department_id, r.proposed_by) && <Decide path={`payout-accounts/${r.id}/decision`} run={run} />}{canDecide(me, r.retire_status, r.department_id, r.retire_by) && <Decide path={`payout-accounts/${r.id}/retire/decision`} run={run} />}{canRetireAccount(r) && <button type="button" onClick={() => void (async () => { const ok = await confirm({ title: 'Retire this payout account?', message: <>New payments will stop using <strong>{r.label}</strong>. This goes through the normal approval steps.</>, tone: 'danger', confirmLabel: 'Propose retirement' }); if (ok !== null) run(() => api(`payout-accounts/${r.id}/retire`)); })()}>Retire</button>}</>]]} />
      {proposer && <Form label="Add account" fields={[['label', 'Label'], ['bankCode', 'Bank', banks.data?.banks.map((b) => [b.code, b.name] as [string, string]) ?? []], ['accountNumber', 'Account number']]} onSubmit={(v) => void (async () => { const found = await apiClient.request<{ account_name: string }>(`banks/resolve?bankCode=${v.bankCode}&accountNumber=${v.accountNumber}`); const ok = await confirm({ title: 'Is this the right bank account?', message: <>The bank returned <strong>{found.account_name}</strong> for {v.accountNumber}. Money paid to this due will settle into this account.</>, tone: 'edit', confirmLabel: 'Add account' }); if (ok !== null) run(() => api('payout-accounts', v)); })()} />}</div></div>}</div></section>;
}
function Reconciliation() {
  const [path, setPath] = useState('');
  return <section className="reconciliation-main"><Header title="Reconciliation" text="Compare NACOS's records against Paystack's directly for a date range." />
    <div className="reconciliation-container">
      <form className="reconciliation-form" onSubmit={(e) => { e.preventDefault(); const f = new FormData(e.currentTarget); setPath(`reports/reconciliation?from=${f.get('startDate')}&to=${f.get('endDate')}`); }}>
        <div className="reconciliation-dates">
          {[['start', 'Start date'], ['end', 'End date']].map(([k, t]) => <label className="reconciliation-field" key={k} htmlFor={`${k}-date`}><span>{t}</span><input type="date" name={`${k}Date`} id={`${k}-date`} required /></label>)}
        </div>
        <div className="reconciliation-actions"><button type="submit">Run reconciliation</button><p>Checks both sides for the same range. This needs a live Paystack key on the server.</p></div>
      </form>
      {!path && <div className="ui-empty"><span className="ui-empty-icon" aria-hidden>⇄</span><strong>No comparison run yet</strong><span>Pick a date range to find payments that exist at Paystack but not here, or the other way round.</span></div>}
    </div>
    {path && <Mismatches key={path} path={path} />}
  </section>;
}
function Mismatches({ path }: { path: string }) {
  const d = useData<{ rows: Row[] }>(path);
  return <div className="reconciliation-results"><div className="dues-card-head"><h2>Result</h2><p className="ui-toolbar-meta"><strong>{d.data?.rows.length ?? 0}</strong> mismatches</p></div>
    {d.error && <p role="status" className="ui-note">{d.error}</p>}<Exports path={path} />
    <Table error={d.error} rows={d.data?.rows} empty="Everything matches." columns={cols(['Reference', 'reference'], ['Problem', 'problem'])} /></div>;
}
const ROLES: [string, string][] = ['TREASURER', 'FIN_SECRETARY', 'DEPT_PRESIDENT', 'FACULTY_PRESIDENT', 'DEPT_ADVISOR', 'FACULTY_ADVISOR', 'SUPER_ADMIN'].map((r) => [r, r.replaceAll('_', ' ').toLowerCase()]);
const roleLabel = (role: string) => ROLES.find(([value]) => value === role)?.[1] ?? role.replaceAll('_', ' ').toLowerCase();
function RoleScope({ admin, departments, roles, save }: { admin: Row; departments: [string, string][]; roles: [string, string][]; save: (role: string, departmentIds: number[]) => void }) {
  const initial = parseIds(admin.department_ids).length ? parseIds(admin.department_ids) : admin.department_id ? [admin.department_id] : [];
  const [role, setRole] = useState<string>(admin.role); const [deptIds, setDeptIds] = useState<number[]>(initial);
  const departmental = role.startsWith('DEPT_'); const optional = role === 'TREASURER' || role === 'FIN_SECRETARY'; const needs = departmental || optional;
  const changed = role !== admin.role || deptIds.join(',') !== initial.join(',');
  const toggle = (id: number) => setDeptIds(deptIds.includes(id) ? deptIds.filter((x) => x !== id) : [...deptIds, id]);
  return <span className="ui-actions"><select aria-label={`Role for ${admin.full_name}`} value={role} onChange={(e) => setRole(e.target.value)}>{roles.map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select>
    {needs && <span className={styles["dept-check-list"]} aria-label={`Departments for ${admin.full_name}`}>{optional && <small>{deptIds.length ? 'Departmental dues only' : 'Faculty dues only'}</small>}{departments.map(([v, t]) => <label key={v}><input type="checkbox" checked={deptIds.includes(Number(v))} onChange={() => toggle(Number(v))} />{t}</label>)}</span>}
    {changed && <button type="button" className="ui-btn" disabled={departmental && !deptIds.length} onClick={() => save(role, needs ? deptIds : [])}>Save</button>}</span>;
}
function Administrators() {
  const session = useSession(); const me = session.data?.user;
  const d = useData<{ admins: Row[] }>('admins'); const departments = useData<{ departments: Row[] }>('departments'); const { run, note } = useAction(() => Promise.all([d.reload(), session.reload()]));
  const [adding, setAdding] = useState(false); const [profileTarget, setProfileTarget] = useState<Row | null>(null);
  const canEdit = is(me?.role, 'SUPER_ADMIN', 'FACULTY_PRESIDENT');
  const canEditRow = (r: Row) => canEdit && r.id !== me?.id && !(me?.role === 'FACULTY_PRESIDENT' && r.role === 'SUPER_ADMIN');
  const canEditProfileRow = (r: Row) => canEdit && !(me?.role === 'FACULTY_PRESIDENT' && r.role === 'SUPER_ADMIN');
  const roleOptions: [string, string][] = me?.role === 'SUPER_ADMIN' ? ROLES : ROLES.filter(([role]) => role !== 'SUPER_ADMIN');
  const depts: [string, string][] = [['', 'Whole faculty'], ...(departments.data?.departments.map((x) => [String(x.id), x.name] as [string, string]) ?? [])];
  const confirm = useConfirm();
  const departmentName = (id: unknown) => departments.data?.departments.find((x) => x.id === id)?.name ?? `Department #${id}`;
  const adminDepartmentIds = (r: Row) => parseIds(r.department_ids).length ? parseIds(r.department_ids) : r.department_id ? [r.department_id] : [];
  const departmentNames = (r: Row) => adminDepartmentIds(r).map(departmentName).join(', ');
  const saveScope = async (r: Row, role: string, departmentIds: number[]) => {
    const names = departmentIds.map(departmentName).join(', ');
    const ok = await confirm({ title: 'Update this administrator’s access?', message: <>Change <strong>{r.full_name}</strong> to <strong>{roleLabel(role)}</strong>{names ? ` for ${names}` : ''}. Their current sessions will be signed out.</>, tone: 'edit', confirmLabel: 'Save access' });
    if (ok !== null) run(() => api(`admins/${r.id}`, { role, departmentIds, active: !!r.active }, 'PATCH'));
  };
  const toggleAdmin = async (r: Row) => {
    const deactivate = !!r.active;
    const ok = await confirm({ title: `${deactivate ? 'Deactivate' : 'Reactivate'} this administrator?`, message: deactivate ? <>This immediately signs <strong>{r.full_name}</strong> out and blocks admin access.</> : <>This restores admin access for <strong>{r.full_name}</strong>.</>, tone: deactivate ? 'danger' : 'approve', confirmLabel: deactivate ? 'Deactivate' : 'Reactivate' });
    if (ok !== null) run(() => api(`admins/${r.id}`, { role: r.role, departmentIds: adminDepartmentIds(r), active: !deactivate }, 'PATCH'));
  };
  const resetTwoFactor = async (r: Row) => {
    const ok = await confirm({ title: 'Reset two-factor authentication?', message: <>The next sign-in for <strong>{r.full_name}</strong> will not ask for an authenticator code until they set it up again.</>, tone: 'danger', confirmLabel: 'Reset 2FA' });
    if (ok !== null) run(() => api(`admins/${r.id}/reset-two-factor`));
  };
  return <section><div className="page-header"><h1>Administrators</h1><div className="admin-page-title"><p>{d.error || (canEdit ? 'Who has elevated access. Treasurer and financial secretary have the same powers. With no department they handle faculty dues only; with departments they handle those departmental dues only.' : 'Read-only list of administrators and their scopes')}</p>{canEdit && <button type="button" onClick={() => setAdding(!adding)}>Add Admin</button>}</div></div>{note}<Table error={d.error} rows={d.data?.admins} columns={[...cols(['Name', 'full_name'], ['Email', 'email']), ['Role', (r) => canEditRow(r) ? <RoleScope key={`${r.role}-${r.department_ids}-${r.department_id}`} admin={r} departments={depts.slice(1)} roles={roleOptions} save={(role, departmentIds) => void saveScope(r, role, departmentIds)} /> : <span className="cell-strong">{roleLabel(r.role)}{adminDepartmentIds(r).length ? ` · ${departmentNames(r)}` : ''}</span>], ['2FA', (r) => <span className="admin-2fa"><Status value={r.two_factor ? 'ACTIVE' : 'INACTIVE'} />{canEditRow(r) && <button type="button" onClick={() => void resetTwoFactor(r)}>{r.two_factor ? 'Reset' : 'Clear'}</button>}</span>], ['', (r) => <span className="ui-actions">{canEditProfileRow(r) && <button type="button" onClick={() => setProfileTarget(r)}>Edit profile</button>}{r.id === me?.id ? <span className="cell-muted">You</span> : canEditRow(r) ? <button type="button" onClick={() => void toggleAdmin(r)}>{r.active ? 'Deactivate' : 'Reactivate'}</button> : <span className="cell-muted">{canEdit && r.role === 'SUPER_ADMIN' ? 'Protected' : 'Read only'}</span>}</span>]]} />
    {adding && canEdit && <AddAdminDialog departments={(departments.data?.departments ?? []) as { id: number; name: string }[]} roles={roleOptions} onClose={() => setAdding(false)} onCreated={() => { setAdding(false); void d.reload(); }} />}
    {profileTarget && <AdminProfileDialog admin={profileTarget as { id: number; full_name: string; email: string; phone: string | null; role: string }} onClose={() => setProfileTarget(null)} onSaved={() => { setProfileTarget(null); void d.reload(); }} />}</section>;
}
function CarryForward({ data, run }: { data: { from: Row | null; to: Row | null; dues: Row[] }; run: (w: () => Promise<unknown>) => void }) {
  const [open, setOpen] = useState(false); const [picked, setPicked] = useState<number[]>(() => data.dues.map((d) => d.id)); const confirm = useConfirm();
  const toggle = (id: number) => setPicked((ids) => ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]);
  const submit = async () => {
    const ok = await confirm({
      title: 'Carry these dues forward?',
      message: <>{picked.length} {picked.length === 1 ? 'due' : 'dues'} will be copied from <strong>{data.from?.label}</strong> into <strong>{data.to?.label}</strong>. The copies start as pending, so they still need the normal officer, department and faculty approvals before students can pay them.</>,
      tone: 'edit',
      confirmLabel: 'Carry forward',
    });
    if (ok !== null) { setOpen(false); run(() => api('dues/carry-forward', { dueIds: picked })); }
  };
  return <div className="carry-forward">
    <div className="carry-forward-head">
      <div><h3>Carry forward from {data.from?.label}</h3><p>These active dues can be copied into {data.to?.label}. Pick the ones that should continue, then review the amounts and scope before the normal approvals.</p></div>
      <button type="button" onClick={() => setOpen(!open)}>{open ? 'Close' : 'Review dues'}</button>
    </div>
    {open && <div className="carry-forward-open">
      <div className="carry-forward-list">{data.dues.map((d) => <label className="carry-forward-item" key={d.id}>
        <input type="checkbox" checked={picked.includes(d.id)} onChange={() => toggle(d.id)} />
        <span className="carry-forward-copy"><strong>{d.name}</strong><small>{dueScope(d)} · {d.levels || 'All levels'} · {d.account_label || `Account #${d.account_id}`}</small></span>
        <span className="carry-forward-amount">{naira(d.amount_kobo)}</span>
      </label>)}</div>
      <div className="carry-forward-actions"><span>{picked.length} of {data.dues.length} selected</span><button type="button" disabled={!picked.length} onClick={() => void submit()}>Carry forward selected</button></div>
    </div>}
  </div>;
}
const dueScope = (d: Row) => String(d.department_names || (d.department_id ? `Department #${d.department_id}` : 'Whole faculty'));
const accountLabel = (accounts: Row[], id: unknown) => accounts.find((a) => a.id === Number(id))?.label ?? (id ? `Account #${id}` : 'None');
const stageHelp = (status: string) => status === 'PENDING_OFFICER' ? 'Legacy approval stage'
  : status === 'PENDING_DEPT' ? 'Departmental president gives first approval'
  : status === 'PENDING_FACULTY' ? 'Faculty president gives final approval'
  : status === 'APPROVED' ? 'Change applied' : status === 'REJECTED' ? 'Change rejected' : '';
function PendingChanges({ raw, row, accounts }: { raw: string; row: Row; accounts: Row[] }) {
  let changes: Row = {};
  try { changes = JSON.parse(raw || '{}'); } catch { return <span className="cell-wrap">{raw}</span>; }
  const items: [string, string, string][] = [];
  if (changes.name !== undefined) items.push(['Name', String(row.due_name ?? ''), String(changes.name)]);
  if (changes.amountKobo !== undefined) items.push(['Amount', naira(row.due_amount_kobo), naira(changes.amountKobo)]);
  if (changes.deadline !== undefined) items.push(['Deadline', row.due_deadline ? fmtDate(row.due_deadline) : 'No deadline', changes.deadline ? fmtDate(changes.deadline) : 'No deadline']);
  if (changes.accountId !== undefined) items.push(['Payout account', row.due_account_label || accountLabel(accounts, row.due_account_id), accountLabel(accounts, changes.accountId)]);
  if (changes.maintenanceKobo !== undefined) items.push(['Maintenance fee', row.due_maintenance_kobo == null ? 'Default' : naira(row.due_maintenance_kobo), changes.maintenanceKobo == null ? 'Default' : naira(changes.maintenanceKobo)]);
  if (changes.active !== undefined) items.push(['Status', row.due_status === 'ACTIVE' ? 'Active' : 'Inactive', changes.active ? 'Active' : 'Inactive']);
  const known = new Set(['name', 'amountKobo', 'deadline', 'accountId', 'maintenanceKobo', 'active']);
  for (const [k, v] of Object.entries(changes)) if (!known.has(k)) items.push([humanize(k), 'Current', String(v)]);
  return <span className="pending-change-values">{items.map(([label, from, to], i) => <span className="pending-change-value" key={`${label}-${i}`}><span className="pending-change-label">{label}</span><span className="pending-change-old">{from}</span><span className="pending-change-arrow" aria-hidden>→</span><span className="pending-change-new">{to}</span></span>)}</span>;
}
const changeText = (raw: string) => {
  try {
    const c = JSON.parse(raw || '{}');
    return Object.entries(c).map(([k, v]) => `${humanize(k.replace(/Kobo$/, ''))}: ${k.endsWith('Kobo') && typeof v === 'number' ? naira(v) : typeof v === 'boolean' ? (v ? 'Yes' : 'No') : v}`).join(' · ');
  } catch { return raw; }
};
function details(r: Row) {
  const p = JSON.parse(r.payload || '{}');
  if (r.type === 'DEFER_ADMISSION') return <span>Defer admission: {p.note}{r.letter_name && <> · <a className={styles['letter-link']} href={`/api/v1/requests/${r.id}/letter`} target="_blank" rel="noreferrer">View signed letter</a></>}</span>;
  return r.type === 'MAINTENANCE_FEE' ? `New maintenance fee: ${naira(p.amountKobo)}` : r.type === 'PROFILE' ? `Change ${p.field} to ${p.value}` : `Pay old due number ${p.dueId}`;
}
const REQUEST_SECTIONS = [
  { title: 'Profile edit requests', hint: 'Name, matric, department or level changes submitted by students.', roles: ['SUPER_ADMIN'], types: ['PROFILE'] },
  { title: 'Old due requests', hint: 'Students asking to pay a due from an earlier session.', roles: ['TREASURER', 'FIN_SECRETARY'], types: ['OLD_DUE'] },
  { title: 'Maintenance fee requests', hint: 'Proposed changes to the fee added to every payment.', roles: ['FACULTY_PRESIDENT'], types: ['MAINTENANCE_FEE'] },
  { title: 'Deferred admission requests', hint: 'Students asking to defer. Open the letter image to check it is readable, and confirm the signed copy was submitted to NACOS before approving.', roles: ['SUPER_ADMIN', 'FACULTY_PRESIDENT'], types: ['DEFER_ADMISSION'] },
] as const;
function AdminProfile({ user, run }: { user: SessionUser; run: (work: () => Promise<unknown>) => Promise<void> }) {
  const [form, setForm] = useState({ fullName: user.full_name, email: user.email, phone: user.phone ?? '', currentPassword: '' });
  useEffect(() => { setForm({ fullName: user.full_name, email: user.email, phone: user.phone ?? '', currentPassword: '' }); }, [user]);
  const update = (key: keyof typeof form, value: string) => setForm((current) => ({ ...current, [key]: value }));
  return <section className="settings-card">
    <div className="settings-card-head"><h2>Your profile</h2><p>Use your official NACOS email. Changing it requires your current password.</p></div>
    <form className="ui-form" onSubmit={(e) => { e.preventDefault(); void run(() => api('auth/me', form, 'PATCH')); }}>
      <label>Full name<input value={form.fullName} onChange={(e) => update('fullName', e.target.value)} minLength={2} required /></label>
      <label>Official email<input type="email" value={form.email} onChange={(e) => update('email', normalizeEmail(e.target.value))} required /></label>
      <label>Phone number<input type="tel" value={form.phone} onChange={(e) => update('phone', e.target.value)} /></label>
      <label>Current password<input type="password" value={form.currentPassword} onChange={(e) => update('currentPassword', e.target.value)} placeholder="Email change only" autoComplete="current-password" /></label>
      <button type="submit">Save profile</button>
    </form>
  </section>;
}
function Settings() {
  const session = useSession(); const me = session.data?.user; const editor = is(me?.role, 'SUPER_ADMIN', 'FACULTY_PRESIDENT'); const confirm = useConfirm();
  const requests = useData<{ requests: Row[] }>('requests'); const departments = useData<{ departments: Row[] }>(editor ? 'departments/all' : null);
  const contacts = useData<{ settings: Row[] }>('settings'); const feeData = useData<{ maintenanceKobo: number }>('settings/maintenance');
  const { run, note } = useAction(() => Promise.all([requests.reload(), departments.reload(), contacts.reload(), feeData.reload(), session.reload()]));
  const fee = feeData.data?.maintenanceKobo;
  const sections = REQUEST_SECTIONS.filter((s) => is(me?.role, ...s.roles));
  const contactFields = [
    { key: 'association_name', label: 'Association name', where: 'Landing page footer, public page footer and receipt verification footer.', required: true, type: 'text' },
    { key: 'contact_phones', label: 'Contact phone numbers', where: 'Landing page footer, public page footer and receipt verification footer.', required: false, type: 'tel' },
    { key: 'support_email', label: 'Support email', where: 'Landing page footer, public page footer and receipt verification footer.', required: false, type: 'email' },
  ] as const;
  const contactValue = (key: string) => contacts.data?.settings.find((s) => s.key === key)?.value ?? '';
  const contactLine = [contactValue('contact_phones'), contactValue('support_email')].filter(Boolean).join(' · ');
  const editContact = async (field: typeof contactFields[number]) => {
    const current = contactValue(field.key);
    const entered = await confirm({ title: `Edit ${field.label.toLowerCase()}`, message: <>Used in the <strong>landing page footer</strong>, <strong>public page footer</strong> and <strong>receipt verification footer</strong>. Changes save immediately.</>, tone: 'edit', confirmLabel: 'Save', input: { label: field.label, initial: current, required: field.required, type: field.type } });
    if (entered === null) return;
    const value = field.key === 'support_email' ? normalizeEmail(entered.trim()) : entered.trim();
    if (value === current) return;
    run(() => api('settings', { [field.key]: value }, 'PATCH'));
  };
  const renameDepartment = async (r: Row) => {
    const name = await confirm({ title: 'Rename this department?', message: 'The new name appears on student records, dues and reports.', tone: 'edit', confirmLabel: 'Save name', input: { label: 'Department name', initial: r.name, required: true } });
    if (name !== null) run(() => api(`departments/${r.id}`, { name, active: !!r.active }, 'PATCH'));
  };
  const toggleDepartment = async (r: Row) => {
    const ok = await confirm({ title: 'Reactivate this department?', message: <>New students and dues can use <strong>{r.name}</strong> again.</>, tone: 'approve', confirmLabel: 'Reactivate' });
    if (ok !== null) run(() => api(`departments/${r.id}`, { name: r.name, active: true }, 'PATCH'));
  };
  const deleteDepartment = async (r: Row) => {
    const ok = await confirm({ title: 'Delete this department?', message: <>The department will no longer be selectable. Students, dues, payments and receipts linked to <strong>{r.name}</strong> keep all their records.</>, tone: 'danger', confirmLabel: 'Delete department' });
    if (ok !== null) run(() => api(`departments/${r.id}`, {}, 'DELETE'));
  };
  return <section className="settings-main"><Header title="Settings" text="Your profile, account security and system configuration" />{note}
    <div className="settings-grid">
      {me && <AdminProfile user={me} run={run} />}
      <section className="settings-card">
        <div className="settings-card-head"><h2>Account security</h2><p>Two factor authentication and password changes for your own account.</p></div>
        <TwoFactor run={run} />
        <Form label="Change password" fields={[['currentPassword', 'Current password', 'password'], ['password', 'New password', 'password']]} onSubmit={(v) => run(() => api('auth/password', v))} />
      </section>
      <section className="settings-card settings-card-wide">
        <div className="settings-card-head"><h2>Maintenance fee</h2><p>Added to every Paystack payment. A change needs faculty president approval.</p></div>
        <div className="settings-fee-row">
          {fee !== undefined ? <p className="settings-current">Current fee <strong>{naira(fee)}</strong></p> : <p className="settings-muted">{feeData.error || 'Loading current fee…'}</p>}
          {me?.role === 'SUPER_ADMIN' ? <Form label="Propose change" fields={[['amount', 'Amount (₦)', 'number']]} onSubmit={(v) => void (async () => { const ok = await confirm({ title: 'Propose this maintenance fee?', message: <>This fee is added to every Paystack payment after the faculty president approves <strong>{naira(kobo(v.amount))}</strong>.</>, tone: 'edit', confirmLabel: 'Send proposal' }); if (ok !== null) run(() => api('requests', { type: 'MAINTENANCE_FEE', amountKobo: kobo(v.amount) })); })()} /> : <p className="settings-muted">Only a super admin can propose a change.</p>}
        </div>
      </section>
    </div>
    {sections.map((s) => <section className="settings-card" key={s.title}>
      <div className="settings-card-head"><h2>{s.title}</h2><p>{s.hint}</p></div>
      <Table error={requests.error} rows={requests.data?.requests.filter((r) => (s.types as readonly string[]).includes(r.type))} search={{ label: `Search ${s.title.toLowerCase()}`, placeholder: 'Search student, status or details', text: (r) => `${r.full_name ?? ''} ${r.type ?? ''} ${r.status ?? ''} ${r.reason ?? ''} ${r.payload ?? ''}` }} empty="No requests waiting for you." columns={[...cols(['Student', 'full_name'], ['Type', 'type'], ['Status', 'status']), ['Details', (r) => <span className="cell-wrap">{details(r)}</span>], ['Note', (r) => <span className="cell-wrap">{r.reason || '—'}</span>], ['', (r) => r.status === 'PENDING' && <Decide path={`requests/${r.id}/decision`} run={run} message={(s.types as readonly string[]).includes('DEFER_ADMISSION') ? 'Confirm the signed letter is attached and the signed copy was submitted to NACOS. Approving deactivates the student and keeps their current level.' : undefined} />]]} />
    </section>)}
    {editor && <>
      <div className="settings-section-head"><h2>Contact and departments</h2><p>Public footer details and the departments used across student records, dues and reports.</p></div>
      <div className="settings-editor-grid">
        <section className="settings-card">
          <div className="settings-card-head"><h2>Contact details</h2><p>Edit one field at a time. These values appear in the landing page footer, public page footer and receipt verification footer.</p></div>
          <dl className="settings-contact-list">{contactFields.map((field) => {
            const value = contactValue(field.key);
            return <div className="settings-contact-row" key={field.key}>
              <div className="settings-contact-copy"><dt>{field.label}</dt><dd>{value || 'Not set'}</dd><small>{field.where}</small></div>
              <button type="button" className="settings-edit" aria-label={`Edit ${field.label.toLowerCase()}`} onClick={() => void editContact(field)}>Edit</button>
            </div>;
          })}</dl>
          <div className="settings-contact-preview">
            <span>Public footer preview</span>
            <p>© {new Date().getFullYear()} <strong>{contactValue('association_name') || 'NACOS'}</strong> · Delta State University.{contactLine && <> Contact: {contactLine}</>}</p>
          </div>
        </section>
        <section className="settings-card">
          <div className="settings-card-head"><h2>Departments</h2><p>Used by student records, dues and reports.</p></div>
          <Table error={departments.error} rows={departments.data?.departments} columns={[...cols(['Name', 'name']), ['Status', (r) => (r.active ? 'Active' : 'Inactive')], ['', (r) => <><button type="button" onClick={() => void renameDepartment(r)}>Edit</button>{r.active ? <button type="button" className="ui-danger" onClick={() => void deleteDepartment(r)}>Delete</button> : <button type="button" onClick={() => void toggleDepartment(r)}>Reactivate</button>}</>]]} />
          <Form label="Add department" fields={[['name', 'Name']]} onSubmit={(v) => run(() => api('departments', v))} />
        </section>
      </div>
    </>}
  </section>;
}
function Resource({ name }: { name: string }) {
  const audit = name === 'audit-logs';
  const d = useData<Row>(audit ? 'audit-logs' : 'security-events');
  const { run, note } = useAction(d.reload);
  const [q, setQ] = useState(''); const [status, setStatus] = useState('');
  const all: Row[] = (audit ? d.data?.rows : d.data?.events) ?? [];
  const rows = all.filter((r) => {
    if (status === 'open' && r.resolved) return false;
    if (status === 'resolved' && !r.resolved) return false;
    const hay = `${r.full_name ?? ''} ${r.action ?? ''} ${r.target ?? ''} ${r.identifier ?? ''} ${r.ip ?? ''}`.toLowerCase();
    return hay.includes(q.trim().toLowerCase());
  });
  return <section className={styles.page}>
    <div className={styles.pageHeader}><h1>{audit ? 'Audit Logs' : 'Security Events'}</h1><p>{d.error || (audit ? 'Administrative actions and account activity' : 'Failed sign-in attempts')}</p></div>
    <div className="resource-toolbar">
      <div className="search-container"><img src="/assets/icons/search.svg" alt="" /><input className="search" type="text" placeholder={audit ? 'Search actions or people' : 'Search users or IPs'} aria-label={audit ? 'Search audit logs' : 'Search security events'} value={q} maxLength={120} onChange={(e) => setQ(e.target.value)} />{q && <button type="button" className="search-clear" aria-label="Clear search" onClick={() => setQ('')}>×</button>}</div>
      {audit ? <Exports path="audit-logs" /> : <select className="ui-select" aria-label="Filter security events" value={status} onChange={(e) => setStatus(e.target.value)}><option value="">All events</option><option value="open">Unresolved</option><option value="resolved">Resolved</option></select>}
    </div>
    <p className="ui-toolbar-meta">Showing <strong>{rows.length}</strong> of {all.length} {audit ? 'entries' : 'events'}</p>{note}
    <Table error={d.error} rows={rows} empty={audit ? 'No audit entries yet.' : 'No failed sign-ins in this view.'} columns={audit ? [
      ['Time', (r) => <span className="cell-muted">{fmtDateTime(r.created_at)}</span>],
      ['Administrator', (r) => <span className="cell-strong">{r.full_name ?? 'System'}</span>],
      ['Action', (r) => <span className="status-pill is-info">{ACTION_LABELS[String(r.action)] ?? humanize(String(r.action))}</span>],
      ['Target', (r) => <span className="cell-mono">{/^\d+$/.test(String(r.target)) ? `#${r.target}` : String(r.target)}</span>],
      ['Detail', (r) => <span className="cell-wrap cell-muted">{String(r.detail ?? '').startsWith('{') ? changeText(String(r.detail)) : r.detail || '—'}</span>],
    ] : [
      ['Time', (r) => <span className="cell-muted">{fmtDateTime(r.created_at)}</span>],
      ['User', (r) => <span className="cell-strong">{r.identifier}</span>],
      ['IP address', (r) => <span className="cell-mono">{r.ip}</span>],
      ['Status', (r) => r.resolved ? <Status value="RESOLVED" /> : <button type="button" onClick={() => void run(() => api(`security-events/${r.id}`, {}, 'PATCH'))}>Mark resolved</button>],
    ]} />
  </section>;
}
export function AdminPage() {
  const name = useLocation().pathname.split('/').pop() ?? 'dashboard';
  const auth = useSession();
  const me = auth.data?.user;
  if (auth.error) return <section className={styles.page}><div className={styles.pageHeader}><h1>Access unavailable</h1><p>{auth.error}</p></div></section>;
  if (!me) return <section className={styles.page}><div className={styles.pageHeader}><h1>Checking access</h1><p>Please wait while your administrator permissions load.</p></div></section>;
  if (PAGE_ROLES[name] && !PAGE_ROLES[name].includes(me.role)) return <section className={styles.page}><div className={styles.pageHeader}><h1>Not available</h1><p>Your role does not have access to this page.</p></div></section>;
  const pages: Record<string, ReactNode> = { dashboard: <Dashboard />, report: <Report />, students: <Students />, transactions: <Transactions />, 'bank-payments': <BankPayments />, 'dues-and-sessions': <DuesAndSessions />, reconciliation: <Reconciliation />, administrators: <Administrators />, settings: <Settings />, 'audit-logs': <Resource name="audit-logs" />, security: <Resource name="security" />, 'verify-receipt': <AdminVerifyReceiptPage /> };
  return <ConfirmProvider>{pages[name] ?? <p>Page not found.</p>}</ConfirmProvider>;
}
