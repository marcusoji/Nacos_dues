import { useEffect, useState } from 'react';
import { Link, useLocation, useParams, useSearchParams } from 'react-router-dom';
import { apiClient } from '../../../api/client';
import { ReceiptDocument } from '../../../components/print/ReceiptDocument';
import { Contacts } from '../../../lib/SiteInfo';
import { currentYear } from '../../../lib/currentYear';
import { errorText, naira } from '../../../lib/useData';
import styles from './ReceiptVerificationPage.module.css';

type Receipt = { name: string; matric: string | null; department: string; due: string; session: string; amountKobo: number; paidAt: string };
type Result = { state: 'valid' | 'invalid' | 'error' | 'checking'; receipt?: Receipt; message: string };

export function ReceiptVerificationPage() {
  const [result, setResult] = useState<Result>();
  const params = useParams();
  const initial = useSearchParams()[0].get('code') ?? params.code ?? '';
  const [verifiedCode, setVerifiedCode] = useState(initial);
  const verify = async (code: string) => {
    setVerifiedCode(code);
    setResult({ state: 'checking', message: 'Checking this code with the NACOS records…' });
    try {
      const r = await apiClient.request<{ status: string; receipt?: Receipt }>('receipts/verification', { method: 'POST', body: { code } });
      if (r.receipt) return setResult({ state: 'valid', receipt: r.receipt, message: 'This receipt was issued by NACOS and is still valid.' });
      setResult({ state: 'invalid', message: r.status === 'cancelled' ? 'This receipt was cancelled.' : 'No receipt has that code. Check the code and try again.' });
    } catch (e) { setResult({ state: 'error', message: errorText(e) }); }
  };
  const fromAdmin = new URLSearchParams(useLocation().search).get('from') === 'admin';
  useEffect(() => { if (initial) void verify(initial); }, [initial]); // code typed on the landing page
  const r = result?.receipt;
  return <div className={styles.shell}>
    <div className={styles.screen}>
    <header className={styles.header}><nav aria-label="Brand"><Link to="/" className={styles.logo}>
      <img src="/assets/logos/NACOS-logo.svg" alt="NACOS Logo" /><img src="/assets/logos/DELSU-logo.svg" alt="DELSU Logo" /><span>NACOS DUES</span>
    </Link></nav></header>
    <main className={styles.main}>
      <div className={styles.intro}><h1>Verify a receipt</h1><p>Input the receipt code and click verify</p></div>
      <form className={styles.form} onSubmit={(event) => { event.preventDefault(); void verify(String(new FormData(event.currentTarget).get('code'))); }}>
        <label htmlFor="receipt-code" className={styles.srOnly}>Receipt Code</label><input id="receipt-code" name="code" placeholder="e.g. NCS-2026-000184" defaultValue={initial} required /><button type="submit">Verify</button>
      </form>
      {result && <div className={`${styles.result} ${styles[result.state]}`} role="status">
        <span className={styles.badge} aria-hidden>{result.state === 'valid' ? '✓' : result.state === 'checking' ? '…' : result.state === 'error' ? '!' : '×'}</span>
        <div className={styles.resultBody}>
          <h2>{result.state === 'valid' ? 'Receipt verified' : result.state === 'checking' ? 'Checking receipt' : result.state === 'error' ? 'Could not check this code' : 'Not a valid receipt'}</h2>
          <p>{result.message}</p>
          {r && <dl className={styles.details}>
            <div><dt>Student</dt><dd>{r.name}{r.matric ? <span>{r.matric}</span> : null}</dd></div>
            <div><dt>Department</dt><dd>{r.department}</dd></div>
            <div><dt>Due</dt><dd>{r.due}<span>{r.session}</span></dd></div>
            <div><dt>Amount paid</dt><dd>{naira(r.amountKobo)}<span>{new Date(r.paidAt).toLocaleDateString('en-NG', { day: '2-digit', month: 'long', year: 'numeric' })}</span></dd></div>
          </dl>}
          {r && <div className={styles.resultActions}><button type="button" onClick={() => window.print()}>Print certificate</button></div>}
        </div>
      </div>}
      <p className={styles.share}>Or share a receipt link like /receipt-verification?code=NCS-2026-000123</p>
      <Link to="/" className={styles.back}>{fromAdmin ? 'Return to admin' : 'Return home'}</Link>
    </main>
    <footer className={styles.footer}><p>© {currentYear()} NACOS · Delta State University.<Contacts /></p></footer>
    </div>
    {r && <ReceiptDocument kind="verification" receipt={{ ...r, code: verifiedCode }} />}
  </div>;
}
