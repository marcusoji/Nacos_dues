import { useEffect, useRef, useState, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import { apiClient } from '../../../api/client';
import { errorText } from '../../../lib/useData';
import styles from '../../../components/feedback/FormDialog.module.css';

const MAX_LETTER = 1_500_000;
const readBase64 = (file: File) => new Promise<string>((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(String(reader.result).split(',')[1] ?? '');
  reader.onerror = () => reject(new Error('Could not read the letter'));
  reader.readAsDataURL(file);
});

export function DeferAdmissionDialog({ onClose, onCreated }: { onClose: () => void; onCreated: () => void }) {
  const [note, setNote] = useState('');
  const [letter, setLetter] = useState<File>();
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const noteRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    const previous = document.activeElement as HTMLElement | null;
    window.setTimeout(() => noteRef.current?.focus(), 0);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = overflow;
      previous?.focus();
    };
  }, [onClose]);

  const pick = (file?: File) => {
    setError('');
    if (!file) { setLetter(undefined); return; }
    if (!/^(application\/pdf|image\/)/.test(file.type)) {
      setLetter(undefined); setError('Attach the signed letter as a PDF or image.'); return;
    }
    if (file.size > MAX_LETTER) {
      setLetter(undefined); setError('The letter must be 1.5MB or smaller.'); return;
    }
    setLetter(file);
  };

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (saving) return;
    if (note.trim().length < 10) { setError('Explain why you are deferring in at least 10 characters.'); return; }
    if (!letter) { setError('Attach the signed letter of deferment.'); return; }
    setSaving(true); setError('');
    try {
      await apiClient.request('requests', { method: 'POST', body: {
        type: 'DEFER_ADMISSION', note: note.trim(), letterBase64: await readBase64(letter), letterName: letter.name,
      } });
      onCreated();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setSaving(false);
    }
  };

  return createPortal(<div className={styles.overlay} onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <div className={styles.dialog} role="dialog" aria-modal="true" aria-labelledby="defer-admission-title">
      <div className={styles.head}>
        <div>
          <span className={styles.eyebrow}>Student profile</span>
          <h2 id="defer-admission-title">Request deferred admission</h2>
          <p className={styles.meta}>Ask NACOS to deactivate your account until you return, without moving you to another level.</p>
        </div>
        <button type="button" className={styles.close} onClick={onClose} aria-label="Close">×</button>
      </div>
      {error && <p className={styles.error} role="alert">{error}</p>}
      <form className={styles.form} onSubmit={submit}>
        <p className={styles.notice}>Attach the signed letter of deferment. You must also submit the signed copy to NACOS before an admin can approve this request. Your account stays active until approval; after approval it is deactivated and your current level is kept.</p>
        <label className={`${styles.field} ${styles.fieldWide}`}><span>Why are you deferring?</span><textarea ref={noteRef} required minLength={10} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Give a short reason for the deferment" /></label>
        <label className={styles.fileField}><span>Signed letter of deferment</span><input type="file" accept="application/pdf,image/*" required onChange={(e) => pick(e.target.files?.[0])} /><small className={styles.fileName}>{letter ? `${letter.name} · ${(letter.size / 1024).toFixed(0)}KB` : 'PDF or image, 1.5MB or smaller.'}</small></label>
        <div className={styles.actions}>
          <button type="button" className={styles.cancel} onClick={onClose}>Cancel</button>
          <button type="submit" className={styles.save} disabled={saving}>{saving ? 'Sending…' : 'Send deferment request'}</button>
        </div>
      </form>
    </div>
  </div>, document.body);
}
