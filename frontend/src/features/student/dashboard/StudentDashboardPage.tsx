import { useEffect, useState, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { apiClient } from '../../../api/client';
import { errorText, naira, useData, type Due } from '../../../lib/useData';
import { useSession } from '../../../lib/useSession';
import { useToast } from '../../../components/feedback/Toast';
import { NotificationBar } from '../../../components/notifications/NotificationBar';
import { normalizeMatric } from '../../../lib/text';
import styles from './StudentDashboard.module.css';

type Quote = { url: string; dueKobo: number; maintenanceKobo: number; feeKobo: number; totalKobo: number };

const DueRow = ({ due, action }: { due: Due; action: ReactNode }) => <div className="due-row">
  <div className="due-row-main">
    <div className="due-row-icon" aria-hidden><img src="/assets/icons/wallet-active-icon.svg" alt="" /></div>
    <div className="due-row-copy">
      <p className="due-row-title">{due.name}</p>
      <div className="due-row-meta">{!due.name.includes(due.session) && <span>{due.session}</span>}</div>
    </div>
  </div>
  <div className="due-row-side">
    <span className="due-row-amount">{naira(due.amountKobo)}</span>
    <span className={`status-pill ${due.pendingReference ? 'is-warning' : 'is-danger'}`}>{due.pendingReference ? 'Pending' : 'Unpaid'}</span>
    <div className="due-row-actions">{action}</div>
  </div>
</div>;

export function StudentDashboardPage() {
  const { data, error, reload } = useData<{ dues: Due[]; canExtend: boolean }>('students/me/dues');
  const me = useSession();
  const toast = useToast(); const [quote, setQuote] = useState<Quote>(); const [matric, setMatric] = useState(''); const [checkingRef, setCheckingRef] = useState<string | null>(null);
  const reference = useSearchParams()[0].get('reference');
  const run = async (work: () => Promise<unknown>) => { try { await work(); } catch (e) { toast(errorText(e), 'error'); } };
  const check = (ref: string) => {
    if (checkingRef) return;
    setCheckingRef(ref);
    return run(async () => {
      const r = await apiClient.request<{ status: string }>(`payments/${encodeURIComponent(ref)}/check`, { method: 'POST', body: {} });
      toast(r.status === 'SUCCESSFUL' ? 'Payment confirmed.' : `Payment is ${r.status.toLowerCase()}.`, r.status === 'SUCCESSFUL' ? 'success' : 'warning');
      await reload();
    }).finally(() => setCheckingRef(null));
  };
  useEffect(() => { if (reference) void check(reference); }, [reference]);
  const user = me.data?.user;
  const levelLabel = user?.level === '400' && data?.canExtend ? '400++' : user?.level;
  const old = useData<{ dues: { id: number; name: string; session: string }[] }>('dues/old');

  const unpaid = data?.dues.filter((d) => !d.paid && !d.legacy) ?? [], paid = data?.dues.filter((d) => d.paid) ?? [];
  const outstanding = unpaid.reduce((n, d) => n + d.amountKobo, 0), settled = paid.reduce((n, d) => n + d.amountKobo, 0);
  const pending = unpaid.filter((d) => d.pendingReference).length;
  return <main className={styles.screenContent}>
    <div className="mobile-profile-nav" aria-label="Student navigation"><Link to="/student/dashboard" className="active" aria-current="page"><div><img src="/assets/icons/dashboard-student-nav.svg" alt="" /></div><span>Dashboard</span></Link><Link to="/student/bank-payments"><div><img src="/assets/icons/bank-payments-student-nav.svg" alt="" /></div><span>Bank Payments</span></Link></div>
    <NotificationBar audience="student" />
    <section className="hero-title"><h1>{user ? `Hi ${user.full_name.split(' ')[0]}` : 'Hi there'}</h1><p>Welcome to your dashboard</p>{user && <p className="dashboard-meta">{user.matric ? `Matric ${user.matric}` : 'Matric not added yet'} · Level {levelLabel}</p>}{error && <p role="status" className="ui-note ui-note-error">{error}</p>}{reference && <button type="button" className="ui-btn" disabled={checkingRef !== null} aria-busy={checkingRef === reference} onClick={() => void check(reference)}>{checkingRef === reference ? <><span className="ui-spinner" aria-hidden /> Checking…</> : 'Check pending'}</button>}
      {user && !user.matric && <form className="ui-form" onSubmit={(e) => { e.preventDefault(); void run(async () => { await apiClient.request('students/me/matric', { method: 'POST', body: { matricNo: matric } }); toast('Matric number saved.', 'success'); await me.reload(); }); }}><label htmlFor="add-matric">Matric Number</label><input id="add-matric" value={matric} onChange={(e) => setMatric(normalizeMatric(e.target.value))} autoCapitalize="characters" required /><button type="submit">Add matric number</button></form>}
      {data?.canExtend && <div className="ui-note ui-note-info">You finished 400 level in an earlier session, so you are shown as 400++. Older-session receipts still follow the normal 400++ flow. If you want a current-session due, continue as an extension student (EXT).<button type="button" className="ui-btn" onClick={() => window.confirm('Continue as an extension student (EXT)? Current-session dues will be added to your record.') && void run(async () => { await apiClient.request('students/me/extension', { method: 'POST', body: {} }); toast('Extension access added. Current-session dues are now available.', 'success'); await me.reload(); await reload(); })}>Continue as EXT for current dues</button></div>}</section>
    {data && <div className="student-summary">
      <article><div className="student-summary-icon is-danger" aria-hidden><img src="/assets/icons/not-paid-dues.svg" alt="" /></div><div className="student-summary-copy"><span>Outstanding</span><strong>{naira(outstanding)}</strong><small>{unpaid.length ? `${unpaid.length} ${unpaid.length === 1 ? 'due' : 'dues'} waiting` : 'Nothing to pay'}</small></div></article>
      <article><div className="student-summary-icon is-success" aria-hidden><img src="/assets/icons/paid-dues.svg" alt="" /></div><div className="student-summary-copy"><span>Paid so far</span><strong>{naira(settled)}</strong><small>{paid.length} {paid.length === 1 ? 'receipt' : 'receipts'} available</small></div></article>
      <article><div className="student-summary-icon is-warning" aria-hidden><img src="/assets/icons/pending-dues.svg" alt="" /></div><div className="student-summary-copy"><span>Pending confirmation</span><strong>{pending}</strong><small>{pending ? 'Check back after Paystack confirms' : 'No payment waiting'}</small></div></article>
    </div>}
    <section className="hero-dues"><div className="dues-card-head"><h2>Active Dues</h2><span className="dues-count">{unpaid.length} outstanding</span></div><div className="hero-dues-list">{unpaid.length ? unpaid.map((d) => <DueRow key={d.obligationId} due={d} action={<>
      {!!d.legacy && <Link className="hero-dues-btn" to="/student/bank-payments">Pay at bank</Link>}
      {!d.legacy && !d.pendingReference && <button type="button" className="hero-dues-btn" onClick={() => void run(async () => setQuote(await apiClient.request<Quote>('payments', { method: 'POST', body: { obligationId: d.obligationId } })))}>Pay</button>}
      {d.pendingReference && <button type="button" className="ui-btn" disabled={checkingRef !== null} aria-busy={checkingRef === d.pendingReference} onClick={() => void check(d.pendingReference!)}>{checkingRef === d.pendingReference ? <><span className="ui-spinner" aria-hidden /> Checking…</> : 'Check'}</button>}
    </>} />) : <div className="ui-empty"><span className="ui-empty-icon" aria-hidden>✓</span><strong>No unpaid dues</strong><span>Every due on your record has a receipt. New dues will appear here.</span></div>}</div>
      {quote && <div role="status" className="ui-quote">
        <p><span>Due</span><b>{naira(quote.dueKobo)}</b></p>
        <p><span>Maintenance fee</span><b>{naira(quote.maintenanceKobo)}</b></p>
        <p><span>Paystack fee</span><b>{naira(quote.feeKobo)}</b></p>
        <p className="ui-quote-total"><span>Total</span><strong>{naira(quote.totalKobo)}</strong></p>
        <p className="ui-quote-note">For pay by transfer, send the exact amount and do not reuse the account number.</p>
        <a className="hero-dues-btn" href={quote.url}>Continue to Paystack</a>
      </div>}</section>
    {!!old.data?.dues.length && <section className="hero-dues"><div className="dues-card-head"><h2>Request an Old Due</h2><span className="dues-count">{old.data.dues.length} available</span></div>{old.data.dues.map((o) => <div className="due-row" key={o.id}><div className="due-row-main"><div className="due-row-icon" aria-hidden><img src="/assets/icons/wallet-inactive.svg" alt="" /></div><div className="due-row-copy"><p className="due-row-title">{o.name}</p><div className="due-row-meta"><span>{o.session}</span><span className="status-pill is-neutral">Earlier session</span></div></div></div><div className="due-row-side"><div className="due-row-actions"><button type="button" className="hero-dues-btn" onClick={() => void run(async () => { await apiClient.request('requests', { method: 'POST', body: { type: 'OLD_DUE', dueId: o.id } }); toast('Request sent. It is waiting for admin approval.', 'success'); })}>Request to pay</button></div></div></div>)}</section>}
    <section className="payment-history-card"><div className="dues-card-head"><h2>Payment History</h2><span className="dues-count">{paid.length} paid</span></div><div className="payment-history-card-info">{paid.length ? paid.map((d) => <div className="history-row" key={d.obligationId}>
      <div className="history-row-main"><div className="history-row-icon" aria-hidden><img src="/assets/icons/paid-dues.svg" alt="" /></div><div className="history-row-copy"><p className="history-row-title">{d.name}</p><div className="history-row-meta">{!d.name.includes(d.session) && <span>{d.session}</span>}</div></div></div>
      <div className="history-row-side"><span className="history-row-amount">{naira(d.amountKobo)}</span><span className="status-pill is-success">Paid</span><Link className="payment-history-btn" to={`/student/receipt?code=${d.receiptCode}`}>View Receipt</Link></div>
    </div>) : <div className="ui-empty"><span className="ui-empty-icon" aria-hidden>⌁</span><strong>No payments yet</strong><span>Receipts appear here as soon as a payment is confirmed.</span></div>}</div></section>
  </main>;
}
