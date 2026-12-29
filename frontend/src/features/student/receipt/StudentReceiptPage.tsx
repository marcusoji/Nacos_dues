import { useEffect, useRef, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { Link, useSearchParams } from 'react-router-dom';
import { apiClient } from '../../../api/client';
import { errorText, naira } from '../../../lib/useData';
import styles from './StudentReceipt.module.css';

type Receipt = { name: string; matric: string | null; department: string; due: string; session: string; amountKobo: number; paidAt: string };
const printedAt = (date: Date) => date.toLocaleString('en-NG', { day: '2-digit', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Lagos' });

export function StudentReceiptPage() {
  const code = useSearchParams()[0].get('code') ?? '';
  const [receipt, setReceipt] = useState<Receipt>(); const [message, setMessage] = useState('Loading…');
  const stampRef = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const previous = document.title;
    const before = () => { document.title = ''; if (stampRef.current) stampRef.current.textContent = printedAt(new Date()); };
    const after = () => { document.title = previous; };
    window.addEventListener('beforeprint', before);
    window.addEventListener('afterprint', after);
    return () => { window.removeEventListener('beforeprint', before); window.removeEventListener('afterprint', after); document.title = previous; };
  }, []);
  useEffect(() => {
    apiClient.request<{ status: string; receipt: Receipt | null }>('receipts/verification', { method: 'POST', body: { code } })
      .then((r) => { setReceipt(r.receipt ?? undefined); setMessage(r.receipt ? '' : 'No valid receipt found.'); }, (e) => setMessage(errorText(e)));
  }, [code]);
  const paid = receipt ? new Date(receipt.paidAt).toLocaleDateString('en-NG', { day: '2-digit', month: 'long', year: 'numeric' }) : '';
  const verifyUrl = `${window.location.origin}/v/${encodeURIComponent(code)}`;
  const rows: [string, string][] = receipt ? [['Receipt code', code], ['Student name', receipt.name], ['Matric number', receipt.matric ?? 'Not yet added'], ['Department', receipt.department], ['Session', receipt.session], ['Due', receipt.due]] : [];
  return <main className={styles.page}><div className={styles.screen}><Link to="/student/dashboard" className="back-to-dashboard"><div><img src="/assets/icons/green-back-arrow.svg" alt="" /></div><p>Back</p></Link><div className="receipt-container">
    {receipt ? <div className="receipt-container-card">
      <div className="receipt-container-card-heading">
        <div className="receipt-container-card-heading-logo">
          <div className="receipt-container-card-heading-logo-img-container"><img src="/assets/icons/nacos-logo.svg" alt="NACOS logo" /></div>
          <div><h1>Payment Receipt</h1><p className="receipt-subtitle">NACOS · Delta State University</p></div>
        </div>
        <p className="receipt-container-state">Verified</p>
      </div>
      <div className="receipt-container-card-main">
        <div className="receipt-amount"><p>{naira(receipt.amountKobo)}</p><span className="receipt-amount-status">Paid</span><p>{receipt.due}</p></div>
        <div className="receipt-details">
          {rows.map(([k, v]) => <div className="receipt-details-info" key={k}><p>{k}</p><p>{v}</p></div>)}
          <div className={`receipt-details-info ${styles.printStamp}`}><p>Printed</p><p><span ref={stampRef}>{printedAt(new Date())}</span></p></div>
          <div className="receipt-details-info"><p>Date paid</p><p>{paid}</p></div>
        </div>
        <p className="receipt-footnote">Anyone can confirm this receipt with code <strong>{code}</strong>. Print it or keep the link for your records.</p>
        <div className={styles.marks}>
          <div className={styles.qr}><QRCodeSVG value={verifyUrl} size={112} level="M" bgColor="#ffffff" fgColor="#000000" includeMargin shapeRendering="crispEdges" aria-label="Scan to verify this receipt" /><span>Scan to verify</span></div>
          <div className={styles.signature}><i /><span>Faculty President</span></div>
          <div className={styles.signature}><i /><span>Association Treasurer</span></div>
        </div>
      </div>
    </div> : <p role="status" className="ui-note">{message}</p>}
    <div className="receipt-actions"><button type="button" className="dues-action print-receipt-btn" disabled={!receipt} onClick={() => window.print()}>Print receipt</button><Link className="dues-action" to={`/receipt-verification?code=${encodeURIComponent(code)}`}>Verify online</Link><Link className="dues-action" to="/student/dashboard">Back to dashboard</Link></div></div></div></main>;
}
