import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { apiClient } from '../../../api/client';
import { errorText, naira, useData } from '../../../lib/useData';
import { useSession } from '../../../lib/useSession';
import { useToast } from '../../../components/feedback/Toast';
import { normalizeEmail, normalizeMatric } from '../../../lib/text';
import styles from './EditProfile.module.css';
import { DeferAdmissionDialog } from './DeferAdmissionDialog';

const locked = [['matric', 'Matric Number'], ['department', 'Department'], ['level', 'Level']] as const;
const humanize = (value: string) => value.toLowerCase().replaceAll('_', ' ').replace(/^./, (c) => c.toUpperCase());
const requestMessage = (status: string, reason: string | null) => reason
  || (status === 'APPROVED' ? 'Approved by an admin.' : status === 'REJECTED' ? 'Rejected by an admin.' : 'Waiting for admin approval.');
const requestDetail = (type: string, payload: string) => {
  try {
    const value = JSON.parse(payload || '{}');
    if (type === 'MAINTENANCE_FEE') return `New fee: ${naira(Number(value.amountKobo))}`;
    if (type === 'PROFILE') return `Change ${String(value.field).replaceAll('_', ' ')} to ${value.value}`;
    if (type === 'OLD_DUE') return `Earlier due #${value.dueId}`;
    if (type === 'DEFER_ADMISSION') return value.note;
  } catch { /* keep the card readable when an old payload is malformed */ }
  return '';
};

export function EditProfilePage() {
  const me = useSession();
  const departments = useData<{ departments: { id: number; name: string }[] }>('departments');
  const dues = useData<{ dues: unknown[]; canExtend: boolean }>('students/me/dues');
  const requests = useData<{ requests: { id: number; type: string; payload: string; status: string; reason: string | null; letter_name: string | null }[] }>('requests');
  const toast = useToast(); const [deferring, setDeferring] = useState(false);
  const user = me.data?.user;
  const currentLevel = user?.level === '400' && dues.data?.canExtend ? '400++' : user?.level ?? '';
  const current = { matric: user?.matric ?? '', level: currentLevel, department: departments.data?.departments.find((d) => d.id === user?.department_id)?.name ?? '' };
  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const v = Object.fromEntries(new FormData(event.currentTarget)) as Record<string, string>;

    try {
      await apiClient.request('students/me', { method: 'PATCH', body: { fullName: v.fullName, email: v.email, phone: v.phone, currentPassword: v.currentPassword } });
      let asked = false;
      for (const [key] of locked) {
        if (!v[key] || v[key].toUpperCase() === current[key].toUpperCase()) continue;
        if (key === 'matric' && !user?.matric) await apiClient.request('students/me/matric', { method: 'POST', body: { matricNo: v[key] } });
        else { await apiClient.request('requests', { method: 'POST', body: { type: 'PROFILE', field: key, value: v[key] } }); asked = true; }
      }
      if (v.password) await apiClient.request('auth/password', { method: 'POST', body: { currentPassword: v.currentPassword, password: v.password } });
      await Promise.all([me.reload(), requests.reload()]);
      toast(asked ? 'Saved. Some changes are waiting for admin approval.' : 'Saved.', 'success');
    } catch (e) { toast(errorText(e), 'error'); }
  };
  const field = (name: string, label: string, value = '', type = 'text', required = false) => <div className="edit-profile-input" key={name}><label htmlFor={`edit-${name}`}>{label}</label><input id={`edit-${name}`} name={name} type={type} defaultValue={value} required={required} autoCapitalize={name === 'matric' ? 'characters' : undefined} onInput={name === 'matric' ? (e) => { e.currentTarget.value = normalizeMatric(e.currentTarget.value); } : name === 'email' ? (e) => { e.currentTarget.value = normalizeEmail(e.currentTarget.value); } : undefined} /></div>;
  return <main className={styles.page}><div className="mobile-profile-nav"><Link to="/student/dashboard"><div><img src="/assets/icons/dashboard-student-nav.svg" alt="" /></div><span>Dashboard</span></Link><Link to="/student/bank-payments"><div><img src="/assets/icons/bank-payments-student-nav.svg" alt="" /></div><span>Bank Payments</span></Link></div><h1>Edit Profile</h1>
    {me.error ? <p role="status" className="ui-note ui-note-error">{me.error}</p> : <p className="ui-note ui-note-info">Matric number, department and level changes need admin approval.</p>}
    <p className="ui-note ui-note-info">400++ is for students who finished 400 level earlier. It does not add current-session dues. Choosing 400 or EXT from 400++ adds current-session dues after approval.</p>
    <section className="profile-requests"><div className="profile-request-row"><div><p className="cell-strong">Deferred admission</p><p className="cell-sub">Deferring keeps your current level when you return. Attach a clear image of your signed letter (25–30KB after preparation) and submit the signed copy to NACOS before an admin can approve it.</p></div><button type="button" className="ui-btn" onClick={() => setDeferring(true)}>Request deferred admission</button></div></section>
    {deferring && <DeferAdmissionDialog onClose={() => setDeferring(false)} onCreated={() => { setDeferring(false); toast('Deferment request sent. It is waiting for the super admin or faculty president.', 'success'); void requests.reload(); }} />}
    {user && departments.data && <form className="edit-profile-form" onSubmit={save}>
      <h2 className="edit-section-title">Personal details</h2><p className="edit-section-note">Your name, email and phone number update straight away. The fields below that are marked for approval are sent to an admin.</p>
      <div className="edit-profile-form-input-container">
      {field('fullName', 'Full Name', user.full_name, 'text', true)}{field('matric', 'Matric Number', current.matric)}
      <div className="edit-profile-input"><label htmlFor="edit-department">Department</label><select id="edit-department" name="department" defaultValue={current.department}>{departments.data.departments.map((d) => <option key={d.id}>{d.name}</option>)}</select></div>
      <div className="edit-profile-input"><label htmlFor="edit-level">Level</label><select id="edit-level" name="level" defaultValue={current.level}>{['100', '200', '300', '400', '400++', 'EXT'].map((l) => <option key={l}>{l}</option>)}</select></div>
      {field('email', 'Email', user.email, 'email', true)}{field('phone', 'Phone Number', user.phone ?? '', 'tel', true)}
      </div>
      <h2 className="edit-section-title">Account security</h2><p className="edit-section-note">Enter your current password to change your email, or to set a new password.</p>
      <div className="edit-profile-form-input-container">{field('currentPassword', 'Current Password', '', 'password')}{field('password', 'New Password', '', 'password')}</div>
      <div className="edit-profile-form-buttons"><button type="submit" className="edit-profile-form-buttons-edit-changes">Save Changes</button><button type="reset">Revert Changes</button></div></form>}
    {!!requests.data?.requests.length && <section className="profile-requests"><h2>Your requests</h2>{requests.data.requests.map((r) => <div className="profile-request-row" key={r.id}><div><p className="cell-strong">{humanize(r.type)}</p>{requestDetail(r.type, r.payload) && <p className="cell-sub">{requestDetail(r.type, r.payload)}</p>}<p className="cell-sub">{requestMessage(r.status, r.reason)}</p>{r.letter_name && <a className="ui-btn" href={`/api/v1/requests/${r.id}/letter`} target="_blank" rel="noreferrer">View signed letter</a>}</div><span className={`status-pill ${r.status === 'APPROVED' ? 'is-success' : r.status === 'REJECTED' ? 'is-danger' : 'is-warning'}`}>{humanize(r.status)}</span></div>)}</section>}</main>;
}
