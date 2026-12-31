import { useEffect, useRef, useState, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import { apiClient } from '../../api/client';
import { errorText } from '../../lib/useData';
import styles from '../../components/feedback/FormDialog.module.css';
import { normalizeEmail } from '../../lib/text';

type Department = { id: number; name: string };
type RoleOption = [string, string];

export function AddAdminDialog({ departments, roles, onClose, onCreated }: {
  departments: Department[];
  roles: RoleOption[];
  onClose: () => void;
  onCreated: () => void;
}) {
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [role, setRole] = useState('TREASURER');
  const [deptIds, setDeptIds] = useState<number[]>([]);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const firstRef = useRef<HTMLInputElement>(null);

  const departmental = role.startsWith('DEPT_');
  const optional = role === 'TREASURER' || role === 'FIN_SECRETARY';
  const needsDepartments = departmental || optional;
  const ready = fullName.trim().length >= 2 && email.trim().length > 3 && password.length >= 12 && (!departmental || deptIds.length > 0);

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

  const toggleDepartment = (id: number) => setDeptIds((ids) => ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]);
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!ready || saving) return;
    setSaving(true); setError('');
    try {
      await apiClient.request('admins', { method: 'POST', body: {
        fullName: fullName.trim(), email: email.trim().toLowerCase(), role,
        temporaryPassword: password, departmentIds: needsDepartments ? deptIds : [],
      } });
      onCreated();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setSaving(false);
    }
  };

  return createPortal(<div className={styles.overlay} onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <div className={styles.dialog} role="dialog" aria-modal="true" aria-labelledby="add-admin-title">
      <div className={styles.head}>
        <div>
          <span className={styles.eyebrow}>Administrators</span>
          <h2 id="add-admin-title">Add an administrator</h2>
          <p className={styles.meta}>Create the account, then set the role and the dues it can handle.</p>
        </div>
        <button type="button" className={styles.close} onClick={onClose} aria-label="Close">×</button>
      </div>
      {error && <p className={styles.error} role="alert">{error}</p>}
      <form className={styles.form} onSubmit={submit}>
        <label className={styles.field}><span>Full name</span><input ref={firstRef} required minLength={2} value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder="e.g. Amaka Obi" /></label>
        <label className={styles.field}><span>Email</span><input required type="email" value={email} onChange={(e) => setEmail(normalizeEmail(e.target.value))} placeholder="name@nacos.test" /></label>
        <label className={styles.field}><span>Role</span><select value={role} onChange={(e) => { setRole(e.target.value); setDeptIds([]); }}>{roles.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
        <label className={styles.field}><span>Temporary password</span><span className={styles.passwordWrap}><input required type={showPassword ? 'text' : 'password'} minLength={12} value={password} onChange={(e) => setPassword(e.target.value)} placeholder="At least 12 characters" /><button type="button" className={styles.reveal} onClick={() => setShowPassword((v) => !v)}>{showPassword ? 'Hide' : 'Show'}</button></span></label>
        <p className={styles.scopeHint}>{optional
          ? (deptIds.length ? 'Departmental officer: handles the selected departments only.' : 'No department selected: this officer handles faculty dues only.')
          : departmental
            ? 'Departmental role: choose at least one department.'
            : 'Faculty-wide role: no departments needed.'}</p>
        {needsDepartments && <fieldset className={styles.departments}>
          <legend>{optional ? 'Departments (optional)' : 'Departments'}</legend>
          {optional && <p>Leave every box empty for faculty dues only. Tick departments for a departmental officer.</p>}
          <div className={styles.departmentList}>{departments.map((d) => <label key={d.id}><input type="checkbox" checked={deptIds.includes(d.id)} onChange={() => toggleDepartment(d.id)} />{d.name}</label>)}</div>
        </fieldset>}
        <div className={styles.actions}>
          <button type="button" className={styles.cancel} onClick={onClose}>Cancel</button>
          <button type="submit" className={styles.save} disabled={!ready || saving}>{saving ? 'Adding…' : 'Add administrator'}</button>
        </div>
      </form>
    </div>
  </div>, document.body);
}
