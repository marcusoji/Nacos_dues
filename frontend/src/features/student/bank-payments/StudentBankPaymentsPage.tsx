import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { apiClient } from '../../../api/client';
import { compressPhoto, toBase64 } from '../../../lib/compressPhoto';
import { errorText, naira, useData, type Due } from '../../../lib/useData';
import { useSession } from '../../../lib/useSession';
import styles from './BankPayments.module.css';

type Teller = { id: number; due: string; session: string; teller_number: string; status: string; reason: string | null; amount_kobo: number; paid_on: string; matric: string | null; bank: string; full_name: string; legacy: number };

const fmtDay = (value: string) => { const d = new Date(`${value}T00:00:00`); return Number.isNaN(d.getTime()) ? value : d.toLocaleDateString('en-NG', { day: 'numeric', month: 'long', year: 'numeric' }); };

export function StudentBankPaymentsPage() {
  const dues = useData<{ dues: Due[] }>('students/me/dues');
  const old = useData<{ dues: { id: number; name: string; session: string; amount_kobo: number }[] }>('dues/old');
  const tellers = useData<{ requests: Teller[] }>('teller-requests');
  const me = useSession(); const [dueId, setDueId] = useState('');
  const selected = dueId.startsWith('due:') ? old.data?.dues.find((d) => `due:${d.id}` === dueId) : dues.data?.dues.find((d) => `obligation:${d.obligationId}` === dueId);
  const legacy = dueId === 'legacy';
  const [photo, setPhoto] = useState<Blob>(); const [preview, setPreview] = useState(''); const [message, setMessage] = useState(''); const [tone, setTone] = useState<'info' | 'success' | 'error'>('info'); const [busy, setBusy] = useState(false);
  const pick = async (file?: File) => {
    setPhoto(undefined); setPreview(''); setMessage(''); setTone('info');
    if (!file) return;
    try { const small = await compressPhoto(file); setPhoto(small); setPreview(URL.createObjectURL(small)); }
    catch (e) { setMessage(errorText(e)); setTone('error'); }
  };
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget, v = Object.fromEntries(new FormData(form)) as Record<string, string>;
    if (!photo) { setMessage('Add a photo of your teller.'); setTone('error'); return; }
    setBusy(true);
    try {
      const [kind, id] = v.obligationId.split(':');
      const target = kind === 'legacy' ? { session: v.legacySession, due: v.legacyDue } : kind === 'due' ? { dueId: Number(id) } : { obligationId: Number(id) };
      await apiClient.request(kind === 'legacy' ? 'teller-requests/legacy' : 'teller-requests', { method: 'POST', body: { ...target, bank: v.bank, tellerNumber: v.tellerNumber, paidOn: v.paidOn, amountKobo: Math.round(Number(v.amount) * 100), photoBase64: await toBase64(photo), notes: v.notes } });
      form.reset(); setDueId(''); setPhoto(undefined); setPreview(''); setMessage(kind === 'legacy' ? 'Older-session receipt sent for review. It is waiting for admin approval.' : 'Teller sent for review. It is waiting for admin approval.'); setTone('success'); await Promise.all([tellers.reload(), dues.reload(), old.reload()]);
    } catch (e) { setMessage(errorText(e)); setTone('error'); }
    setBusy(false);
  };
  return <main className={styles.page}><div className="mobile-profile-nav" aria-label="Student navigation"><Link to="/student/dashboard"><div><img src="/assets/icons/dashboard-student-nav.svg" alt=""/></div><span>Dashboard</span></Link><Link to="/student/bank-payments" className="active" aria-current="page"><div><img src="/assets/icons/bank-payments-student-nav.svg" alt=""/></div><span>Bank Payments</span></Link></div><section className="bank-payments-container"><h1>Bank Payment</h1><p>For dues you already paid at the bank with a teller.</p><form onSubmit={submit}><div className="bank-payments-container-top">
    {[['ticket-full-name', 'Full Name', me.data?.user.full_name], ['ticket-matric-number', 'Matric Number', me.data?.user.matric ?? ''], ['ticket-session', 'Session', legacy ? 'Earlier session' : selected?.session ?? '']].map(([id, label, value]) => <div className="bank-payments-container-input" key={id}><label htmlFor={id!}>{label}</label><input id={id!} value={value ?? ''} readOnly /></div>)}<div className="bank-payments-container-input"><label htmlFor="obligationId">Dues</label><select id="obligationId" name="obligationId" required value={dueId} onChange={(e) => setDueId(e.target.value)}><option value="" disabled>Select Due</option>{dues.data?.dues.filter((d) => !d.paid).map((d) => <option key={`obligation:${d.obligationId}`} value={`obligation:${d.obligationId}`}>{d.name}, {d.session} ({naira(d.amountKobo)})</option>)}{old.data?.dues.map((d) => <option key={`due:${d.id}`} value={`due:${d.id}`}>{d.name}, {d.session} ({naira(d.amount_kobo)}) · Earlier session</option>)}<option value="legacy">Older session receipt (not listed)</option></select></div>{legacy && <><div className="bank-payments-container-input"><label htmlFor="legacySession">Earlier session</label><input id="legacySession" name="legacySession" placeholder="2024/2025" pattern="[0-9]{4}/[0-9]{4}" title="Use YYYY/YYYY" required /></div><div className="bank-payments-container-input"><label htmlFor="legacyDue">Due name</label><input id="legacyDue" name="legacyDue" placeholder="2024/2025 Session Due" required /></div></>}
    {[['bank', 'Bank', 'text'], ['tellerNumber', 'Teller Number', 'text'], ['paidOn', 'Date Paid', 'date'], ['amount', 'Amount (₦)', 'number']].map(([id, label, type]) => <div className="bank-payments-container-input" key={id}><label htmlFor={id}>{label}</label><input id={id} name={id} type={type} step={type === 'number' ? '0.01' : undefined} required /></div>)}
    <div className="bank-payments-container-input"><label htmlFor="photo">Photo of Teller</label><input id="photo" type="file" accept="image/*" required onChange={(e) => void pick(e.target.files?.[0])} /></div></div>{legacy && <p className="ui-note">This records a receipt for a session before the system started. The money counts in this session's collections, but the receipt shows the earlier session.</p>}
    <div className="bank-payments-container-textarea"><label htmlFor="ticket-notes">Notes (Optional)</label><textarea name="notes" id="ticket-notes" rows={5} maxLength={500} /></div>
    {preview && <figure><img src={preview} alt="Teller preview" style={{ maxWidth: '100%' }} /><figcaption>Check that the teller number, amount and date are readable before sending.</figcaption></figure>}
    <button type="submit" disabled={busy}><img src="/assets/icons/ticket.svg" alt="" /><span>{busy ? 'Sending…' : 'Create Ticket'}</span></button>{message || dues.error ? <p role="status" className={`ui-note ui-note-${dues.error ? 'error' : tone}`}>{message || dues.error}</p> : null}</form></section>
    <section className="your-tickets-container"><div className="dues-card-head"><h2>Your Tickets</h2><span className="dues-count">{tellers.data?.requests.length ?? 0} submitted</span></div>{tellers.data?.requests.length ? tellers.data.requests.map((t) => {
      const tone = t.status === 'APPROVED' ? 'is-success' : t.status === 'REJECTED' ? 'is-danger' : 'is-warning';
      return <div className="tickets-card" key={t.id}>
        <div className="ticket-card-head"><div className="ticket-card-title"><div className="ticket-card-icon" aria-hidden><img src={`/assets/icons/${t.status === 'APPROVED' ? 'paid-dues.svg' : t.status === 'REJECTED' ? 'not-paid-dues.svg' : 'pending-dues.svg'}`} alt="" /></div><p className="ticket-card-name">{t.full_name}</p></div><span className="ticket-card-date">{fmtDay(t.paid_on)}</span></div>
        <div className="ticket-card-body"><strong className="ticket-card-amount">{naira(t.amount_kobo)}</strong><span className={`status-pill ${tone}`}>{t.status.toLowerCase()}</span><span className="ticket-card-matric">{t.matric}</span><span className="ticket-card-code">{t.bank} · {t.teller_number}</span></div>
        <p className="ticket-card-due">{t.due}{t.session ? ` · ${t.session}` : ''}{t.legacy ? ' · Legacy receipt' : ''}{t.reason ? ` — ${t.reason}` : ''}</p>
      </div>;
    }) : <div className="ui-empty"><span className="ui-empty-icon" aria-hidden>⌁</span><strong>{tellers.error ? 'Could not load your tickets' : 'No tellers yet'}</strong><span>{tellers.error || 'Send a teller here when you have paid at the bank. It will appear in this list for review.'}</span></div>}</section></main>;
}
