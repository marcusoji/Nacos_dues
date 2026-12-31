import styles from './ReportDocument.module.css';

type Row = Record<string, unknown>;

const money = (value: unknown) => `₦${Math.round(Number(value ?? 0)).toLocaleString('en-NG')}`;
const number = (value: unknown) => Number(value ?? 0).toLocaleString('en-NG');

export function ReportDocument({ summary, students, filters, session }: {
  summary: Row[];
  students: Row[];
  filters: [string, string][];
  session: string;
}) {
  const total = (key: string) => summary.reduce((sum, row) => sum + Number(row[key] ?? 0), 0);
  const expected = total('expected');
  const collected = total('collected');
  const online = total('online');
  const offline = total('offline');
  const outstanding = total('outstanding');
  const paidAgainstDues = Math.max(expected - outstanding, 0);
  const collectionRate = expected ? Math.min(100, Math.round((paidAgainstDues / expected) * 100)) : 0;
  const now = new Date();
  const generated = now.toLocaleString('en-NG', { day: '2-digit', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  return <article className={styles.document}>
    <img className="print-watermark" src="/assets/logos/NACOS-logo.svg" alt="" aria-hidden />
    <header className={styles.letterhead}>
      <div className={styles.brand}>
        <img src="/assets/logos/NACOS-logo.svg" alt="" />
        <img src="/assets/logos/DELSU-logo.svg" alt="" />
        <div><strong>NACOS</strong><span>Delta State University</span><small>National Association of Computer Science Students</small></div>
      </div>
      <div className={styles.docType}><span>Official financial record</span><strong>{session}</strong><small>Generated {generated}</small></div>
    </header>
    <div className={styles.rule} />

    <section className={styles.titleRow}>
      <div>
        <p className={styles.kicker}>Dues reconciliation &amp; compliance</p>
        <h1>Statement of account</h1>
        <p className={styles.lede}>Expected dues and outstanding balances follow the due session. Cash received follows the payment date; legacy receipts count as cash only.</p>
      </div>
      <div className={styles.stamp}><span>NACOS</span><strong>OFFICIAL</strong><small>DELSU CHAPTER</small></div>
    </section>

    <section className={styles.meta}>
      {filters.map(([label, value]) => <div key={label}><span>{label}</span><strong>{value}</strong></div>)}
      <div><span>Report ID</span><strong className={styles.mono}>NCD-{now.getFullYear()}-{String(now.getMonth() + 1).padStart(2, '0')}</strong></div>
    </section>

    <section className={styles.metrics}>
      <div><span>Expected dues</span><strong>{money(expected)}</strong><small>Full obligation value</small></div>
      <div><span>Cash collected</span><strong>{money(collected)}</strong><small>By payment date</small></div>
      <div><span>Online cash</span><strong>{money(online)}</strong><small>Paid through Paystack</small></div>
      <div><span>Bank/teller cash</span><strong>{money(offline)}</strong><small>Approved bank tellers</small></div>
    </section>

    <section className={styles.health}>
      <div className={styles.healthTop}><span>Collection health</span><strong>{collectionRate}%</strong></div>
      <div className={styles.progress}><span style={{ width: `${collectionRate}%` }} /></div>
      <p><b>{money(outstanding)}</b> remains outstanding across {number(total('students'))} students in this scope.</p>
    </section>

    <section className={styles.section}>
      <div className={styles.sectionHead}><div><p className={styles.kicker}>Department breakdown</p><h2>Summary by department</h2></div><span>{summary.length} departments</span></div>
      <table className={styles.table}>
        <thead><tr><th>Department</th><th className={styles.num}>Students</th><th className={styles.num}>Expected</th><th className={styles.num}>Cash collected</th><th className={styles.num}>Outstanding</th></tr></thead>
        <tbody>
          <tr className={styles.allRow}><td className={styles.strong}>All</td><td className={styles.num}>{number(total('students'))}</td><td className={styles.num}>{money(expected)}</td><td className={styles.num}>{money(collected)}</td><td className={`${styles.num} ${outstanding > 0 ? styles.owed : ''}`}>{money(outstanding)}</td></tr>
          {summary.map((row) => <tr key={String(row.department)}>
            <td className={styles.strong}>{String(row.department ?? '—')}</td>
            <td className={styles.num}>{number(row.students)}</td>
            <td className={styles.num}>{money(row.expected)}</td>
            <td className={styles.num}>{money(row.collected)}</td>
            <td className={`${styles.num} ${Number(row.outstanding ?? 0) > 0 ? styles.owed : ''}`}>{money(row.outstanding)}</td>
          </tr>)}
        </tbody>
      </table>
    </section>

    <section className={styles.section}>
      <table className={`${styles.table} ${styles.studentTable}`}>
        <colgroup><col className={styles.colStudent} /><col className={styles.colMatric} /><col className={styles.colDepartment} /><col className={styles.colLevel} /><col className={styles.colStatus} /></colgroup>
        <thead>
          <tr className={styles.tableTitle}><th colSpan={5}><div className={styles.tableTitleInner}><div><p className={styles.kicker}>Student register</p><h2>Student payment status</h2></div><span>{students.length} students · {session}</span></div></th></tr>
          <tr><th>Student</th><th>Matric number</th><th>Department</th><th>Level</th><th className={styles.num}>Status</th></tr>
        </thead>
        <tbody>{students.length ? students.map((row, index) => {
          const owing = Number(row.unpaid_dues ?? 0);
          return <tr key={String(row.id ?? row.matric ?? index)}>
            <td className={styles.strong}>{String(row.full_name ?? '—')}</td>
            <td className={styles.mono}>{String(row.matric ?? 'Not added')}</td>
            <td>{String(row.department ?? '—')}</td>
            <td>{String(row.level ?? '—')}</td>
            <td className={`${styles.num} ${owing ? styles.owed : styles.clear}`}>{owing ? `${number(owing)} unpaid` : 'Paid'}</td>
          </tr>;
        }) : <tr><td colSpan={5} className={styles.empty}>No students match the selected filters.</td></tr>}</tbody>
      </table>
    </section>

    <section className={styles.signoff}>
      <div className={styles.signature}><span>Faculty President</span><i /><strong>Signature / date</strong></div>
      <div className={styles.signature}><span>Association Treasurer</span><i /><strong>Signature / date</strong></div>
    </section>

    <footer className={styles.footer}>
      <p>Generated from the official NACOS Dues ledger. Figures reflect the filters shown above at the time of generation.</p>
      <span>NACOS · Delta State University · Confidential financial record</span>
    </footer>
  </article>;
}
