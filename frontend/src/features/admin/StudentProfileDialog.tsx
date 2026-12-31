import { useEffect, useState, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import { apiClient } from '../../api/client';
import { errorText } from '../../lib/useData';
import styles from './StudentProfileDialog.module.css';
import { normalizeEmail, normalizeMatric } from '../../lib/text';

type Department = { id: number; name: string };
type StudentProfile = {
  id: number; full_name: string; matric: string | null; email: string; phone: string | null;
  department_id: number | null; level: string; active: number; last_session: string | null;
};
type StudentForm = {
  fullName: string; matric: string; email: string; phone: string;
  departmentId: string; level: string; active: boolean;
};
const LEVELS = ['100', '200', '300', '400', '400++', 'EXT'];

export function StudentProfileDialog({ studentId, departments, onClose, onSaved }: {
  studentId: number; departments: Department[]; onClose: () => void; onSaved: () => void;
}) {
  const [profile, setProfile] = useState<StudentProfile>();
  const [form, setForm] = useState<StudentForm>();
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    let active = true;
    apiClient.request<{ student: StudentProfile }>(`students/${studentId}`).then(({ student }) => {
      if (!active) return;
      setProfile(student);
      setForm({
        fullName: student.full_name, matric: student.matric ?? '', email: student.email, phone: student.phone ?? '',
        departmentId: String(student.department_id ?? ''), level: student.level, active: !!student.active,
      });
    }).catch((e) => { if (active) setError(errorText(e)); });
    return () => { active = false; };
  }, [studentId]);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.removeEventListener('keydown', onKey); document.body.style.overflow = overflow; };
  }, [onClose]);
  const update = <K extends keyof StudentForm>(key: K, value: StudentForm[K]) => setForm((current) => current ? { ...current, [key]: value } : current);
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!form) return;
    setSaving(true); setError('');
    try {
      await apiClient.request(`students/${studentId}`, { method: 'PATCH', body: {
        fullName: form.fullName.trim(), matric: form.matric.trim().toUpperCase() || null,
        email: form.email.trim().toLowerCase(), phone: form.phone.trim(),
        departmentId: Number(form.departmentId), level: form.level, active: form.active,
      } });
      onSaved(); onClose();
    } catch (e) { setError(errorText(e)); } finally { setSaving(false); }
  };
  const changingToPlus = !!profile && !!form && form.level === '400++' && profile.level !== '400++';
  const leavingPlus = !!profile && !!form && profile.level === '400++' && form.level !== '400++';
  const departmentOptions = profile?.department_id && !departments.some((d) => d.id === profile.department_id)
    ? [{ id: profile.department_id, name: 'Current department (inactive)' }, ...departments]
    : departments;
  return createPortal(<div className={styles.overlay} onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <div className={styles.dialog} role="dialog" aria-modal="true" aria-labelledby="student-profile-title">
      <div className={styles.head}>
        <div>
          <span className={styles.eyebrow}>Student profile</span>
          <h2 id="student-profile-title">{profile?.full_name ?? 'Loading student…'}</h2>
          {profile?.level === '400++' && <p className={styles.meta}>Currently 400++ · last session {profile.last_session ?? 'not set'}</p>}
        </div>
        <button type="button" className={styles.close} onClick={onClose} aria-label="Close">×</button>
      </div>
      {error && <p className={styles.error} role="alert">{error}</p>}
      {!form ? <p className={styles.loading}>Loading…</p> : <form className={styles.form} onSubmit={submit}>
        <label className={styles.field}><span>Full name</span><input required minLength={2} value={form.fullName} onChange={(e) => update('fullName', e.target.value)} /></label>
        <label className={styles.field}><span>Matric number</span><input value={form.matric} onChange={(e) => update('matric', normalizeMatric(e.target.value))} placeholder="e.g. FOC/25/26/340417" /></label>
        <label className={styles.field}><span>Email</span><input required type="email" value={form.email} onChange={(e) => update('email', normalizeEmail(e.target.value))} /></label>
        <label className={styles.field}><span>Phone number</span><input required minLength={7} value={form.phone} onChange={(e) => update('phone', e.target.value)} /></label>
        <label className={styles.field}><span>Department</span><select required value={form.departmentId} onChange={(e) => update('departmentId', e.target.value)}>
          {!form.departmentId && <option value="" disabled>Select department</option>}
          {departmentOptions.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
        </select></label>
        <label className={styles.field}><span>Level</span><select value={form.level} onChange={(e) => update('level', e.target.value)}>
          {LEVELS.map((l) => <option key={l} value={l}>{l}</option>)}
        </select></label>
        <label className={styles.active}><input type="checkbox" checked={form.active} onChange={(e) => update('active', e.target.checked)} /><span>Account is active</span></label>
        {changingToPlus && <p className={styles.warning}>Setting 400++ moves this student to the previous session and removes unpaid current-session dues. A payment or teller on a current-session due will block the save.</p>}
        {leavingPlus && <p className={styles.warning}>Leaving 400++ puts this student on the current session and adds current-session dues.</p>}
        {!form.active && <p className={styles.warning}>This student is deactivated. Their current level is kept. Reactivating returns them at the same level in the current session, so use this after an approved deferment.</p>}
        <div className={styles.actions}>
          <button type="button" className={styles.cancel} onClick={onClose}>Cancel</button>
          <button type="submit" className={styles.save} disabled={saving}>{saving ? 'Saving…' : 'Save profile'}</button>
        </div>
      </form>}
    </div>
  </div>, document.body);
}
