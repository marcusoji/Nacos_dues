import { useEffect, useRef, type ReactNode } from 'react';
import type { FormTone } from './useApiForm';
import styles from './FormAlert.module.css';

type Props = {
  id: string;
  message: string;
  tone?: FormTone | 'success';
  title?: string;
  focusKey?: number;
};

const icons: Record<'error' | 'warning' | 'info' | 'success', ReactNode> = {
  error: <svg viewBox="0 0 20 20" fill="none" aria-hidden="true"><circle cx="10" cy="10" r="8" stroke="currentColor" strokeWidth="1.7" /><path d="M10 5.9v5" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" /><circle cx="10" cy="13.7" r="1" fill="currentColor" /></svg>,
  warning: <svg viewBox="0 0 20 20" fill="none" aria-hidden="true"><path d="M8.6 3.6a1.6 1.6 0 0 1 2.8 0l5.4 10a1.6 1.6 0 0 1-1.4 2.4H4.6a1.6 1.6 0 0 1-1.4-2.4l5.4-10Z" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" /><path d="M10 7.4v3.4" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /><circle cx="10" cy="13.3" r=".95" fill="currentColor" /></svg>,
  info: <svg viewBox="0 0 20 20" fill="none" aria-hidden="true"><circle cx="10" cy="10" r="8" stroke="currentColor" strokeWidth="1.7" /><path d="M10 9v5" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" /><circle cx="10" cy="6.1" r="1" fill="currentColor" /></svg>,
  success: <svg viewBox="0 0 20 20" fill="none" aria-hidden="true"><circle cx="10" cy="10" r="8" stroke="currentColor" strokeWidth="1.7" /><path d="m6.3 10.2 2.3 2.3 5-5" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" /></svg>,
};

export function FormAlert({ id, message, tone = 'error', title, focusKey = 0 }: Props) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!message) return;
    const node = ref.current;
    if (!node) return;
    node.focus({ preventScroll: true });
    node.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, [focusKey, message]);

  const defaultTitle = tone === 'warning' ? 'Too many attempts' : tone === 'success' ? 'Done' : 'Could not sign in';
  return <div ref={ref} id={id} className={`form-alert ${styles.alert} ${styles[tone]}`} role={tone === 'info' || tone === 'success' ? 'status' : 'alert'} aria-atomic="true" tabIndex={-1}>
    <span className={styles.icon}>{icons[tone]}</span>
    <div className={styles.copy}>
      <p className={styles.title}>{title ?? defaultTitle}</p>
      <p className={styles.body}>{tone === 'warning' ? message.replace(/^Too many attempts\.\s*/i, '') : message}</p>
    </div>
  </div>;
}
