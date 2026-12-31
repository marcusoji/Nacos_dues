import { useEffect, useState, type FormEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import { apiClient } from '../../../api/client';
import { ReceiptDocument } from '../../../components/print/ReceiptDocument';
import { errorText, naira } from '../../../lib/useData';
import { useToast } from '../../../components/feedback/Toast';
import styles from './AdminVerifyReceiptPage.module.css';

type Receipt = { name: string; matric: string | null; department: string; due: string; session: string; amountKobo: number; paidAt: string };
type Result = { state: 'valid' | 'invalid' | 'error' | 'checking'; receipt?: Receipt; message: string };

export function AdminVerifyReceiptPage() {
  const toast = useToast();
  const initial = useSearchParams()[0].get('code') ?? '';
  const [code, setCode] = useState(initial);
  const [checkedCode, setCheckedCode] = useState(initial);
  const [result, setResult] = useState<Result>();
  const verify = async (value: string) => {
    const next = value.trim().toUpperCase();
    if (!next) return;
    setCode(next);
    setCheckedCode(next);
    setResult({ state: 'checking', message: 'Checking this code with the NACOS records…' });
    try {
      const r = await apiClient.request<{ status: string; receipt?: Receipt }>('receipts/verification', { method: 'POST', body: { code: next } });
      if (r.receipt) { setResult({ state: 'valid', receipt: r.receipt, message: 'This receipt was issued by NACOS and is still valid.' }); toast('This receipt was issued by NACOS and is still valid.', 'success', 'Receipt verified'); return; }
      const message = r.status === 'cancelled' ? 'This receipt was cancelled.' : 'No receipt has that code. Check the code and try again.';
      setResult({ state: 'invalid', message }); toast(message, 'warning', 'Not a valid receipt');
    } catch (e) { setResult({ state: 'error', message: errorText(e) }); }
  };
  useEffect(() => { if (initial) void verify(initial); }, []);
  const receipt = result?.receipt;
  return <>
    <section className={styles.screen}>
      <div className={styles.header}><p>Receipt tools</p><h1>Verify a receipt</h1><span>Confirm a payment record and print the certificate when the student needs a copy.</span></div>
      <form className={styles.form} onSubmit={(event: FormEvent<HTMLFormElement>) => { event.preventDefault(); void verify(code); }}>
        <label htmlFor="admin-receipt-code">Receipt code</label>
        <div className={styles.searchRow}><input id="admin-receipt-code" value={code} onChange={(event) => setCode(event.target.value)} placeholder="e.g. NCS-2026-000123" autoComplete="off" required /><button type="submit" disabled={result?.state === 'checking'}>{result?.state === 'checking' ? 'Checking…' : 'Verify'}</button></div>
      </form>
      {result && <div className={`${styles.result} ${styles[result.state]}`} role="status">
        <span className={styles.badge} aria-hidden>{result.state === 'valid' ? '✓' : result.state === 'checking' ? '…' : result.state === 'error' ? '!' : '×'}</span>
        <div className={styles.resultBody}>
          <h2>{result.state === 'valid' ? 'Receipt verified' : result.state === 'checking' ? 'Checking receipt' : result.state === 'error' ? 'Could not check this code' : 'Not a valid receipt'}</h2>
          <p>{result.message}</p>
          {receipt && <dl className={styles.details}>
            <div><dt>Student</dt><dd>{receipt.name}{receipt.matric ? <span>{receipt.matric}</span> : null}</dd></div>
            <div><dt>Department</dt><dd>{receipt.department}</dd></div>
            <div><dt>Due</dt><dd>{receipt.due}<span>{receipt.session}</span></dd></div>
            <div><dt>Amount paid</dt><dd>{naira(receipt.amountKobo)}<span>{new Date(receipt.paidAt).toLocaleDateString('en-NG', { day: '2-digit', month: 'long', year: 'numeric' })}</span></dd></div>
          </dl>}
          {receipt && <div className={styles.actions}><button type="button" onClick={() => window.print()}>Print certificate</button><span>Only administrators can print this certificate.</span></div>}
        </div>
      </div>}
    </section>
    {receipt && <ReceiptDocument kind="verification" receipt={{ ...receipt, code: checkedCode }} />}
  </>;
}
