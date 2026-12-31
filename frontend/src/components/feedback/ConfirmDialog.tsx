import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import styles from './ConfirmDialog.module.css';

export type ConfirmTone = 'approve' | 'reject' | 'edit' | 'danger';
export type ConfirmInput = {
  label: string;
  initial?: string;
  placeholder?: string;
  multiline?: boolean;
  required?: boolean;
  type?: 'text' | 'number' | 'email' | 'tel';
};
export type ConfirmOptions = {
  title: string;
  message: ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: ConfirmTone;
  input?: ConfirmInput;
};
type Pending = { options: ConfirmOptions; resolve: (value: string | null) => void };
type Confirm = (options: ConfirmOptions) => Promise<string | null>;

const ConfirmContext = createContext<Confirm | null>(null);

export function useConfirm() {
  const confirm = useContext(ConfirmContext);
  if (!confirm) throw new Error('useConfirm must be used inside ConfirmProvider');
  return confirm;
}

const ICONS: Record<ConfirmTone, ReactNode> = {
  approve: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="m5 12.5 4.2 4L19 6.8" /></svg>,
  reject: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><path d="m7 7 10 10M17 7 7 17" /></svg>,
  edit: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round"><path d="M4 20h4l10.5-10.5a2.1 2.1 0 0 0-3-3L5 17v3Z" /><path d="m13.8 7.2 3 3" /></svg>,
  danger: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 3.5 21 20H3L12 3.5Z" /><path d="M12 9v5M12 17.3v.2" /></svg>,
};

export function ConfirmProvider({ children }: { children: ReactNode }) {
  const [pending, setPending] = useState<Pending | null>(null);
  const [value, setValue] = useState('');
  const textRef = useRef<HTMLInputElement>(null);
  const areaRef = useRef<HTMLTextAreaElement>(null);
  const confirmRef = useRef<HTMLButtonElement>(null);
  const pendingRef = useRef(false);

  const confirm = useCallback<Confirm>((options) => new Promise((resolve) => {
    // A second confirm while one is open must not stack a dialog or leave its promise hanging.
    if (pendingRef.current) { resolve(null); return; }
    pendingRef.current = true;
    setPending({ options, resolve: (value) => { pendingRef.current = false; resolve(value); } });
    setValue(options.input?.initial ?? '');
  }), []);

  const finish = useCallback((result: string | null) => {
    setPending((current) => { current?.resolve(result); return null; });
    pendingRef.current = false;
  }, []);

  useEffect(() => {
    if (!pending) return;
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') finish(null); };
    document.addEventListener('keydown', onKey);
    const previous = document.activeElement as HTMLElement | null;
    window.setTimeout(() => (areaRef.current ?? textRef.current ?? confirmRef.current)?.focus(), 0);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = overflow;
      previous?.focus();
    };
  }, [pending, finish]);

  const tone = pending?.options.tone ?? 'edit';
  const input = pending?.options.input;
  const canConfirm = !input?.required || value.trim().length > 0;

  return <ConfirmContext.Provider value={confirm}>
    {children}
    {pending && createPortal(<div className={styles.overlay} onMouseDown={(event) => { if (event.target === event.currentTarget) finish(null); }}>
      <div className={`${styles.dialog} ${styles[tone]}`} role="dialog" aria-modal="true" aria-labelledby="confirm-title" aria-describedby="confirm-message">
        <span className={styles.icon} aria-hidden>{ICONS[tone]}</span>
        <div className={styles.copy}>
          <h2 id="confirm-title">{pending.options.title}</h2>
          <div id="confirm-message" className={styles.message}>{pending.options.message}</div>
        </div>
        {input && <label className={styles.field}>
          <span>{input.label}</span>
          {input.multiline
            ? <textarea ref={areaRef} value={value} placeholder={input.placeholder} rows={3} onChange={(event) => setValue(event.target.value)} />
            : <input ref={textRef} type={input.type ?? 'text'} value={value} placeholder={input.placeholder} onChange={(event) => setValue(event.target.value)} />}
        </label>}
        <div className={styles.actions}>
          <button type="button" className={styles.cancel} onClick={() => finish(null)}>{pending.options.cancelLabel ?? 'Cancel'}</button>
          <button ref={confirmRef} type="button" className={styles.confirm} disabled={!canConfirm} onClick={() => finish(input ? value : '')}>{pending.options.confirmLabel ?? 'Continue'}</button>
        </div>
      </div>
    </div>, document.body)}
  </ConfirmContext.Provider>;
}
