import type { DashboardReceipt } from '../../types/receipt';
import styles from './ReceiptPrint.module.css';

export function ReceiptCard({ receipt }: { receipt: DashboardReceipt }) {
  const details = [['Dues:', receipt.due], ['Student Name:', receipt.student], ['Matric Number:', receipt.matric], ['Department:', receipt.department], ['Faculty:', receipt.faculty], ['Payment Method:', receipt.method]];
  return <div className="receipt-container-card"><div className="receipt-container-card-heading"><div className="receipt-container-card-heading-logo"><div className="receipt-container-card-heading-logo-img-container"><img src="/assets/icons/nacos-logo.svg" alt="NACOS Logo" /></div><h1>NACOS DUES</h1></div><p className="receipt-container-state">{receipt.state}</p></div><div className="receipt-container-card-main"><div className="receipt-amount"><p>{receipt.amount}</p><p>ref: {receipt.reference}</p></div><div className="receipt-details">{details.map(([label, value]) => <div className="receipt-details-info" key={label}><p>{label}</p><p>{value}</p></div>)}<div className="receipt-details-info"><p>Date:</p><div className="receipt-details-info-date"><p><span>{receipt.date}</span>, <span />{receipt.time}</p></div></div></div><div className="payment-signatures"><div><img src="/assets/icons/qr-code.svg" alt="" /></div>{receipt.signatures.map((signature) => <div className="payment-signatures-info" key={signature}><div className="signature-line" /><label>{signature}</label></div>)}</div></div></div>;
}

export function ReceiptPrint({ receipt }: { receipt: DashboardReceipt }) {
  return <div className={`${styles.printSurface} print-only-receipt`} aria-hidden="true"><ReceiptCard receipt={receipt} /></div>;
}


