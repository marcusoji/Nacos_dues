import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { errorText } from '../../lib/useData';
import styles from './Toast.module.css';

export type ToastTone = 'success' | 'error' | 'warning' | 'info';
type ToastItem = { id: number; message: string; tone: ToastTone; title: string };

type Toast = (message: string, tone?: ToastTone, title?: string) => void;
const ToastContext = createContext<Toast>(() => undefined);
const DEFAULT_TITLE: Record<ToastTone, string> = {
  success: 'Done',
  error: 'Something went wrong',
  warning: 'Please check',
  info: 'Notice',
};
const LIFETIME: Record<ToastTone, number> = { success: 4500, error: 8000, warning: 7000, info: 6000 };

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const timers = useRef(new Map<number, ReturnType<typeof setTimeout>>());
  const nextId = useRef(0);
  const last = useRef<{ message: string; tone: ToastTone; at: number }>();

  const dismiss = useCallback((id: number) => {
    const timer = timers.current.get(id);
    if (timer) clearTimeout(timer);
    timers.current.delete(id);
    setItems((current) => current.filter((item) => item.id !== id));
  }, []);

  const toast = useCallback<Toast>((message, tone = 'info', title) => {
    if (!message.trim()) return;
    const now = Date.now();
    if (last.current?.message === message && last.current.tone === tone && now - last.current.at < 1200) return;
    last.current = { message, tone, at: now };
    const id = ++nextId.current;
    const item = { id, message, tone, title: title ?? DEFAULT_TITLE[tone] };
    setItems((current) => [...current.slice(-3), item]);
    timers.current.set(id, setTimeout(() => dismiss(id), LIFETIME[tone]));
  }, [dismiss]);

  useEffect(() => {
    const onActionError = (event: Event) => toast(errorText((event as CustomEvent).detail), 'error');
    const onNetworkError = () => toast('Check your connection and try again. Your details have not been lost.', 'warning', 'Network error');
    // A later successful write supersedes the failure notice from an earlier retry.
    const onWriteSuccess = () => setItems((current) => current.filter((item) => item.tone !== 'error' && item.tone !== 'warning'));
    window.addEventListener('api:action-error', onActionError);
    window.addEventListener('api:network-error', onNetworkError);
    window.addEventListener('api:write-success', onWriteSuccess);
    return () => { window.removeEventListener('api:action-error', onActionError); window.removeEventListener('api:network-error', onNetworkError); window.removeEventListener('api:write-success', onWriteSuccess); };
  }, [toast]);

  useEffect(() => () => {
    timers.current.forEach((timer) => clearTimeout(timer));
    timers.current.clear();
  }, []);

  return <ToastContext.Provider value={toast}>
    {children}
    {createPortal(<div className={styles.viewport} aria-live="polite" aria-atomic="false">
      {items.map((item) => <section key={item.id} className={`${styles.toast} ${styles[item.tone]}`} role={item.tone === 'error' ? 'alert' : 'status'}>
        <span className={styles.icon} aria-hidden>{item.tone === 'success' ? '✓' : item.tone === 'error' ? '!' : item.tone === 'warning' ? '!' : 'i'}</span>
        <div className={styles.copy}><strong>{item.title}</strong><p>{item.message}</p></div>
        <button type="button" className={styles.close} aria-label="Dismiss notification" onClick={() => dismiss(item.id)}>×</button>
      </section>)}
    </div>, document.body)}
  </ToastContext.Provider>;
}

export const useToast = () => useContext(ToastContext);
