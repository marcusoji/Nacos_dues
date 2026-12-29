import { QRCodeSVG } from 'qrcode.react';
import styles from './ReceiptDocument.module.css';

export type PrintableReceipt = {
  code: string;
  name: string;
  matric: string | null;
  department: string;
  due: string;
  session: string;
  amountKobo: number;
  paidAt: string;
};

const naira = (kobo: number) => `₦${Math.round(kobo / 100).toLocaleString('en-NG')}`;
const longDate = (value: string) => new Date(value).toLocaleDateString('en-NG', { day: '2-digit', month: 'long', year: 'numeric' });

export function ReceiptDocument({ receipt, kind = 'receipt' }: { receipt: PrintableReceipt; kind?: 'receipt' | 'verification' }) {
  const verification = kind === 'verification';
  const generated = new Date().toLocaleString('en-NG', { day: '2-digit', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  const verifyUrl = `${window.location.origin}/v/${encodeURIComponent(receipt.code)}`;
  return <article className={styles.document}>
    <img className={styles.watermark} src="/assets/logos/NACOS-logo.svg" alt="" aria-hidden />
    <div className={styles.letterhead}>
      <div className={styles.brand}>
        <img src="/assets/logos/NACOS-logo.svg" alt="" />
        <img src="/assets/logos/DELSU-logo.svg" alt="" />
        <div><strong>NACOS</strong><span>Delta State University</span><small>National Association of Computer Science Students</small></div>
      </div>
      <div className={styles.docType}><span>{verification ? 'Certificate of verification' : 'Official dues receipt'}</span><strong>{receipt.code}</strong><small>{verification ? `Verified ${generated}` : `Issued ${longDate(receipt.paidAt)}`}</small></div>
    </div>
    <div className={styles.rule} />

    <div className={styles.titleRow}>
      <div>
        <p className={styles.kicker}>{verification ? 'Receipt verification' : 'Payment confirmation'}</p>
        <h1>{verification ? 'Verified receipt' : 'Payment receipt'}</h1>
        <p className={styles.lede}>{verification ? 'This certificate confirms that the receipt code below matches a valid payment record held by NACOS Delta State University.' : 'This receipt confirms a payment recorded against the student’s dues obligation in the NACOS ledger.'}</p>
      </div>
      <div className={styles.seal}><span>✓</span><strong>{verification ? 'VERIFIED' : 'PAID'}</strong><small>NACOS · DELSU</small></div>
    </div>

    <div className={styles.amountPanel}>
      <div><span>Amount paid</span><strong>{naira(receipt.amountKobo)}</strong><small>{receipt.due}</small></div>
      <div className={styles.amountMeta}><span>Academic session</span><strong>{receipt.session}</strong><small>Payment date · {longDate(receipt.paidAt)}</small></div>
    </div>

    <div className={styles.details}>
      <div><span>Student name</span><strong>{receipt.name}</strong></div>
      <div><span>Matric number</span><strong className={styles.mono}>{receipt.matric ?? 'Not yet added'}</strong></div>
      <div><span>Department</span><strong>{receipt.department}</strong></div>
      <div><span>Due paid</span><strong>{receipt.due}</strong></div>
      <div><span>Receipt code</span><strong className={styles.mono}>{receipt.code}</strong></div>
      <div><span>Date paid</span><strong>{longDate(receipt.paidAt)}</strong></div>
    </div>

    <div className={styles.verification}>
      <div className={styles.check} aria-hidden>✓</div>
      <div>
        <strong>{verification ? 'This receipt is valid.' : 'Keep this receipt safe.'}</strong>
        <p>{verification ? 'The details above match the official NACOS Dues record at the time this certificate was generated.' : 'Anyone can confirm this receipt by entering the receipt code at the NACOS verification page.'}</p>
        <span>Verify at /v/{receipt.code}</span>
      </div>
    </div>

    <div className={styles.marks}>
      <div className={styles.qr}>
        <QRCodeSVG value={verifyUrl} size={112} level="M" bgColor="#ffffff" fgColor="#000000" includeMargin shapeRendering="crispEdges" aria-label="Scan to verify this receipt" />
        <span>Scan to verify</span>
      </div>
      <div className={styles.signature}><i /><span>Faculty President</span><small>Signature / date</small></div>
      <div className={styles.signature}><i /><span>Association Treasurer</span><small>Signature / date</small></div>
    </div>

    <div className={styles.footer}>
      <p>NACOS · Delta State University · Generated {generated} · {verification ? 'Verified record' : 'Official payment record'}.</p>
      <span>{receipt.code}</span>
    </div>
  </article>;
}
