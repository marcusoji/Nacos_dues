import { Link } from 'react-router-dom';
import styles from './LogoutAlert.module.css';

type Props = {
  cancelTo: string;
  pending?: boolean;
  onLogout: () => void;
};

export function LogoutAlert({ cancelTo, pending = false, onLogout }: Props) {
  return <main className={styles.page}>
    <section className={styles.card} role="alertdialog" aria-labelledby="logout-title" aria-describedby="logout-description">
      <span className={styles.icon} aria-hidden>
        <svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <path d="M12 3v9" />
          <path d="M6.4 6.4a8 8 0 1 0 11.2 0" />
        </svg>
      </span>
      <div className={styles.copy}>
        <h1 id="logout-title">Log Out</h1>
        <p id="logout-description">Do you want to end this session?</p>
      </div>
      <div className={styles.actions}>
        <Link to={cancelTo} className={styles.cancel}>Cancel</Link>
        <button type="button" className={styles.logout} onClick={onLogout} disabled={pending} aria-busy={pending}>
          {pending ? 'Logging out…' : 'Log Out'}
        </button>
      </div>
    </section>
  </main>;
}
