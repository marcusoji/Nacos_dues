import { useEffect, useRef, useState } from 'react';
import styles from './NetworkStatus.module.css';

type Status = 'online' | 'offline' | 'server' | 'restored';

const copy: Record<Exclude<Status, 'online'>, string> = {
  offline: "You're offline. Reconnect to the internet and try again.",
  server: 'Network error. Check your connection and try again.',
  restored: 'Back online.',
};

export function NetworkStatus() {
  const [status, setStatus] = useState<Status>(() => navigator.onLine ? 'online' : 'offline');
  const statusRef = useRef(status);
  const wasOffline = useRef(status === 'offline');
  const timer = useRef<number>();
  statusRef.current = status;

  useEffect(() => {
    const clearRestored = () => {
      if (timer.current) window.clearTimeout(timer.current);
      timer.current = undefined;
    };
    const showRestored = () => {
      clearRestored();
      setStatus('restored');
      timer.current = window.setTimeout(() => setStatus('online'), 3500);
    };
    const offline = () => { wasOffline.current = true; clearRestored(); setStatus('offline'); };
    const online = () => { if (wasOffline.current) showRestored(); else setStatus('online'); wasOffline.current = false; };
    const apiError = () => { if (navigator.onLine) setStatus('server'); };
    const apiOnline = () => { if (statusRef.current === 'server') showRestored(); };
    window.addEventListener('offline', offline);
    window.addEventListener('online', online);
    window.addEventListener('api:network-error', apiError);
    window.addEventListener('api:online', apiOnline);
    return () => {
      clearRestored();
      window.removeEventListener('offline', offline);
      window.removeEventListener('online', online);
      window.removeEventListener('api:network-error', apiError);
      window.removeEventListener('api:online', apiOnline);
    };
  }, []);

  if (status === 'online') return null;
  const canRetry = status === 'offline' || status === 'server';
  return <div className={`${styles.banner} ${styles[status]}`} role="status" aria-live="polite">
    <span className={styles.icon} aria-hidden="true">
      {status === 'restored'
        ? <svg viewBox="0 0 20 20" fill="none"><path d="m4.5 10.5 3.1 3.1 7.9-7.9" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>
        : <svg viewBox="0 0 20 20" fill="none"><path d="M10 16.2h.01" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" /><path d="M6.4 12.8a5.1 5.1 0 0 1 7.2 0M3.4 9.2a9.4 9.4 0 0 1 13.2 0" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" /></svg>}
    </span>
    <span className={styles.text}>{copy[status]}</span>
    {canRetry && <button type="button" className={styles.retry} onClick={() => window.location.reload()}>Retry</button>}
  </div>;
}
