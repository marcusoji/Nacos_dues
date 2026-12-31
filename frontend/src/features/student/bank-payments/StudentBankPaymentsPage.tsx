import { useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { apiClient } from '../../../api/client';
import { compressPhoto, toBase64 } from '../../../lib/compressPhoto';
import { errorText, naira, useData, type Due } from '../../../lib/useData';
import { sentenceCase } from '../../../lib/text';
import { useSession } from '../../../lib/useSession';
import { useToast } from '../../../components/feedback/Toast';
import styles from './BankPayments.module.css';

type Teller = { id: number; due: string; session: string; accounting_session: string | null; teller_number: string; status: string; reason: string | null; amount_kobo: number; paid_on: string; matric: string | null; bank: string; full_name: string; legacy: number };
type OldDue = { id: number; name: string; session: string; amount_kobo: number };
type Draft = {
  legacy: boolean;
  target: Record<string, string | number>;
  session: string;
  dueName: string;
  bank: string;
  tellerNumber: string;
  paidOn: string;
  amountKobo: number;
  notes: string;
};

const fmtDay = (value: string) => { const d = new Date(`${value}T00:00:00`); return Number.isNaN(d.getTime()) ? value : d.toLocaleDateString('en-NG', { day: 'numeric', month: 'long', year: 'numeric' }); };
const uniqueNames = (names: string[]) => Array.from(new Set(names.map(sentenceCase).filter(Boolean))).sort((a, b) => a.localeCompare(b));

export function StudentBankPaymentsPage() {
  const dues = useData<{ dues: Due[] }>('students/me/dues');
  const old = useData<{ dues: OldDue[] }>('dues/old');
  const tellers = useData<{ requests: Teller[] }>('teller-requests');
  const me = useSession();
  const toast = useToast();
  const formRef = useRef<HTMLFormElement>(null);
  const [dueId, setDueId] = useState('');
  const [photo, setPhoto] = useState<Blob>();
  const [preview, setPreview] = useState('');
  const [busy, setBusy] = useState(false);
  const [draft, setDraft] = useState<Draft>();
  const [confirmed, setConfirmed] = useState(false);
  const selected = dueId.startsWith('due:') ? old.data?.dues.find((d) => `due:${d.id}` === dueId) : dues.data?.dues.find((d) => `obligation:${d.obligationId}` === dueId);
  const legacy = dueId === 'legacy';
  const existingDueNames = uniqueNames([...(dues.data?.dues ?? []).map((d) => d.name), ...(old.data?.dues ?? []).map((d) => d.name)]);
  const maxPaidOn = new Date().toISOString().slice(0, 10);

  const pick = async (file?: File) => {
    setPhoto(undefined); setPreview('');
    if (!file) return;
    try { const small = await compressPhoto(file); setPhoto(small); setPreview(URL.createObjectURL(small)); }
    catch (e) { toast(errorText(e), 'error'); }
  };

  const review = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const v = Object.fromEntries(new FormData(event.currentTarget)) as Record<string, string>;
    if (!photo) { toast('Add a photo of your teller.', 'warning'); return; }
    const [kind, id] = v.obligationId.split(':');
    const amountKobo = Math.round(Number(v.amount) * 100);
    if (!Number.isFinite(amountKobo) || amountKobo <= 0) { toast('Enter the amount shown on the teller.', 'warning'); return; }
    const dueName = kind === 'legacy' ? sentenceCase(v.legacyDue ?? '') : selected?.name ?? '';
    if (!dueName) { toast('Choose a due or enter the due name on the receipt.', 'warning'); return; }
    setDraft({
      legacy: kind === 'legacy',
      target: kind === 'legacy' ? { session: v.legacySession } : kind === 'due' ? { dueId: Number(id) } : { obligationId: Number(id) },
      session: kind === 'legacy' ? v.legacySession : selected?.session ?? '',
      dueName,
      bank: v.bank.trim().toUpperCase(),
      tellerNumber: v.tellerNumber.trim().toUpperCase(),
      paidOn: v.paidOn,
      amountKobo,
      notes: v.notes,
    });
    setConfirmed(false);
  };

  const send = async (value: Draft) => {
    if (!photo) { toast('Add a photo of your teller.', 'warning'); return; }
    setBusy(true);
    try {
      const body = {
        ...(value.legacy ? { session: String(value.target.session), due: value.dueName } : value.target),
        bank: value.bank,
        tellerNumber: value.tellerNumber,
        paidOn: value.paidOn,
        amountKobo: value.amountKobo,
        photoBase64: await toBase64(photo),
        notes: value.notes,
      };
      await apiClient.request(value.legacy ? 'teller-requests/legacy' : 'teller-requests', { method: 'POST', body });
      formRef.current?.reset(); setDueId(''); setPhoto(undefined); setPreview(''); setDraft(undefined); setConfirmed(false);
      toast(value.legacy ? 'Older-session receipt sent for review. It is waiting for admin approval.' : 'Teller sent for review. It is waiting for admin approval.', 'success');
      await Promise.all([tellers.reload(), dues.reload(), old.reload()]);
    } catch (e) { toast(errorText(e), 'error'); }
    setBusy(false);
  };

  return <main className={styles.page}>
    <div className="mobile-profile-nav" aria-label="Student navigation"><Link to="/student/dashboard"><div><img src="/assets/icons/dashboard-student-nav.svg" alt="" /></div><span>Dashboard</span></Link><Link to="/student/bank-payments" className="active" aria-current="page"><div><img src="/assets/icons/bank-payments-student-nav.svg" alt="" /></div><span>Bank Payments</span></Link></div>
    <section className="bank-payments-container"><h1>Bank Payment</h1><p>For dues you already paid at the bank with a teller.</p>{!legacy && <p className="ui-note ui-note-info">Enter the exact amount shown for the selected due. A different amount is rejected.</p>}
      <form ref={formRef} onSubmit={review}>
        <fieldset disabled={!!draft} className={styles.fields}>
          <div className="bank-payments-container-top">
            {[['ticket-full-name', 'Full Name', me.data?.user.full_name], ['ticket-matric-number', 'Matric Number', me.data?.user.matric ?? ''], ['ticket-session', 'Session', legacy ? 'Earlier session' : selected?.session ?? '']].map(([id, label, value]) => <div className="bank-payments-container-input" key={id}><label htmlFor={id!}>{label}</label><input id={id!} value={value ?? ''} readOnly /></div>)}
            <div className="bank-payments-container-input"><label htmlFor="obligationId">Dues</label><select id="obligationId" name="obligationId" required value={dueId} onChange={(e) => setDueId(e.target.value)}><option value="" disabled>Select Due</option>{dues.data?.dues.filter((d) => !d.paid && !d.legacy).map((d) => <option key={`obligation:${d.obligationId}`} value={`obligation:${d.obligationId}`}>{d.name}, {d.session} ({naira(d.amountKobo)})</option>)}{old.data?.dues.map((d) => <option key={`due:${d.id}`} value={`due:${d.id}`}>{d.name}, {d.session} ({naira(d.amount_kobo)}) · Earlier session</option>)}<option value="legacy">Older session receipt (not listed)</option></select></div>
            {legacy && <><div className="bank-payments-container-input"><label htmlFor="legacySession">Earlier session</label><input id="legacySession" name="legacySession" placeholder="2024/2025" pattern="[0-9]{4}/[0-9]{4}" title="Use YYYY/YYYY" required /></div><div className="bank-payments-container-input"><label htmlFor="legacyDue">Due name on receipt</label><input id="legacyDue" name="legacyDue" list="legacy-due-options" placeholder="Start typing or choose a due name" autoComplete="off" required onBlur={(e) => { e.currentTarget.value = sentenceCase(e.currentTarget.value); }} /><datalist id="legacy-due-options">{existingDueNames.map((name) => <option key={name} value={name} />)}</datalist><small className={styles.hint}>Choose a due already on record, or type the name exactly as it appears on your teller. We will put it in sentence case.</small></div></>}
            {[['bank', 'Bank', 'text'], ['tellerNumber', 'Teller Number', 'text'], ['paidOn', 'Date Paid', 'date'], ['amount', 'Amount (₦)', 'number']].map(([id, label, type]) => <div className="bank-payments-container-input" key={id}><label htmlFor={id}>{label}</label><input id={id} name={id} type={type} step={type === 'number' ? '0.01' : undefined} max={id === 'paidOn' ? maxPaidOn : undefined} required onInput={id === 'bank' || id === 'tellerNumber' ? (e) => { e.currentTarget.value = e.currentTarget.value.toUpperCase(); } : undefined} /></div>)}
            <div className="bank-payments-container-input"><label htmlFor="photo">Photo of Teller</label><input id="photo" type="file" accept="image/*" required onChange={(e) => void pick(e.target.files?.[0])} /></div>
          </div>
          <div className="bank-payments-container-textarea"><label htmlFor="ticket-notes">Notes (Optional)</label><textarea name="notes" id="ticket-notes" rows={5} maxLength={500} /></div>
          {preview && <figure><img src={preview} alt="Teller preview" style={{ maxWidth: '100%' }} /><figcaption>Check that the teller number, amount and date are readable before sending.</figcaption></figure>}
        </fieldset>
        {!draft && <button type="submit" disabled={busy}><img src="/assets/icons/ticket.svg" alt="" /><span>Review ticket</span></button>}
        {dues.error ? <p role="status" className="ui-note ui-note-error">{dues.error}</p> : null}
      </form>
      {draft && <section className={styles.confirm} aria-labelledby="confirm-title">
        <p className={styles.confirmEyebrow}>Final check</p>
        <h2 id="confirm-title">Confirm these details before sending</h2>
        <p>This is what the finance office will review and what will appear on your receipt.</p>
        <dl className={styles.confirmGrid}>
          <div><dt>Student</dt><dd>{me.data?.user.full_name ?? '—'}</dd></div>
          <div><dt>Matric number</dt><dd>{me.data?.user.matric ?? 'Not added'}</dd></div>
          <div><dt>Session</dt><dd>{draft.session}</dd></div>
          <div><dt>Due name on receipt</dt><dd>{draft.dueName}</dd></div>
          <div><dt>Bank</dt><dd>{draft.bank}</dd></div>
          <div><dt>Teller number</dt><dd>{draft.tellerNumber}</dd></div>
          <div><dt>Date paid</dt><dd>{fmtDay(draft.paidOn)}</dd></div>
          <div><dt>Amount</dt><dd>{naira(draft.amountKobo)}</dd></div>
          {draft.notes && <div><dt>Notes</dt><dd>{draft.notes}</dd></div>}
        </dl>
        <label className={styles.confirmCheck}><input type="checkbox" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} /> I have checked these details and they match my teller.</label>
        <div className={styles.confirmActions}>
          <button type="button" className={styles.secondary} onClick={() => { setDraft(undefined); setConfirmed(false); }}>Edit details</button>
          <button type="button" className={styles.primary} disabled={!confirmed || busy} onClick={() => void send(draft)}>{busy ? 'Sending…' : 'Confirm and send'}</button>
        </div>
      </section>}
    </section>
    <section className="your-tickets-container"><div className="dues-card-head"><h2>Your Tickets</h2><span className="dues-count">{tellers.data?.requests.length ?? 0} submitted</span></div>{tellers.data?.requests.length ? tellers.data.requests.map((t) => {
      const tone = t.status === 'APPROVED' ? 'is-success' : t.status === 'REJECTED' ? 'is-danger' : 'is-warning';
      return <div className="tickets-card" key={t.id}>
        <div className="ticket-card-head"><div className="ticket-card-title"><div className="ticket-card-icon" aria-hidden><img src={`/assets/icons/${t.status === 'APPROVED' ? 'paid-dues.svg' : t.status === 'REJECTED' ? 'not-paid-dues.svg' : 'pending-dues.svg'}`} alt="" /></div><p className="ticket-card-name">{t.full_name}</p></div><span className="ticket-card-date">{fmtDay(t.paid_on)}</span></div>
        <div className="ticket-card-body"><strong className="ticket-card-amount">{naira(t.amount_kobo)}</strong><span className={`status-pill ${tone}`}>{t.status.toLowerCase()}</span><span className="ticket-card-matric">{t.matric}</span><span className="ticket-card-code">{t.bank} · {t.teller_number}</span></div>
        <p className="ticket-card-due">{t.due}{t.session ? ` · ${t.session}` : ''}{t.legacy ? ' · Legacy receipt' : ''}{t.accounting_session && t.accounting_session !== t.session ? ` · Cash ${t.accounting_session}` : ''}{t.reason ? ` — ${t.reason}` : ''}</p>
      </div>;
    }) : <div className="ui-empty"><span className="ui-empty-icon" aria-hidden>⌁</span><strong>{tellers.error ? 'Could not load your tickets' : 'No tellers yet'}</strong><span>{tellers.error || 'Send a teller here when you have paid at the bank. It will appear in this list for review.'}</span></div>}</section>
  </main>;
}
