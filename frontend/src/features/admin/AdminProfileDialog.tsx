import { useEffect, useRef, useState, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import { apiClient } from '../../api/client';
import { errorText } from '../../lib/useData';
import { normalizeEmail } from '../../lib/text';
import styles from '../../components/feedback/FormDialog.module.css';

type Admin = { id: number; full_name: string; email: string; phone: string | null; role: string };

export function AdminProfileDialog({ admin, onClose, onSaved }: { admin: Admin; onClose: () => void; onSaved: () => void }) {
  const [fullName, setFullName] = useState(admin.full_name);
  const [email, setEmail] = useState(admin.email);
  const [phone, setPhone] = useState(admin.phone ?? '');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const firstRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    const previous = document.activeElement as HTMLElement | null;
    window.setTimeout(() => firstRef.current?.focus(), 0);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = overflow;
      previous?.focus();
    };
  }, [onClose]);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (saving) return;
    setSaving(true); setError('');
    try {
      await apiClient.request(`admins/${admin.id}/profile`, { method: 'PATCH', body: {
        fullName: fullName.trim(), email: email.trim().toLowerCase(), phone: phone.trim(),
      } });
      onSaved();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setSaving(false);
    }
  };

  return createPortal(<div className={styles.overlay} onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <div className={styles.dialog} role="dialog" aria-modal="true" aria-labelledby="edit-admin-profile-title">
      <div className={styles.head}>
        <div>
          <span className={styles.eyebrow}>Administrator profile</span>
          <h2 id="edit-admin-profile-title">Edit {admin.full_name}</h2>
          <p className={styles.meta}>Change the name, official email or phone number. The email is the sign-in address.</p>
        </div>
        <button type="button" className={styles.close} onClick={onClose} aria-label="Close">×</button>
      </div>
      {error && <p className={styles.error} role="alert">{error}</p>}
      <form className={styles.form} onSubmit={submit}>
        <label className={styles.field}><span>Full name</span><input ref={firstRef} required minLength={2} value={fullName} onChange={(e) => setFullName(e.target.value)} /></label>
        <label className={styles.field}><span>Official email</span><input required type="email" value={email} onChange={(e) => setEmail(normalizeEmail(e.target.value))} /></label>
        <label className={styles.field}><span>Phone number</span><input type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} /></label>
        <div className={styles.actions}>
          <button type="button" className={styles.cancel} onClick={onClose}>Cancel</button>
          <button type="submit" className={styles.save} disabled={saving || fullName.trim().length < 2}>{saving ? 'Saving…' : 'Save profile'}</button>
        </div>
      </form>
    </div>
  </div>, document.body);
}
