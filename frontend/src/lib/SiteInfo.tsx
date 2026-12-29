import { useData } from './useData';

export function Contacts() {
  const { data } = useData<{ settings: { key: string; value: string }[] }>('settings');
  const value = (k: string) => data?.settings.find((s) => s.key === k)?.value;
  const parts = [value('contact_phones'), value('support_email')].filter(Boolean);
  return parts.length ? <> Contact: {parts.join(' · ')}</> : null;
}
export function AdminWho() {
  const { data } = useData<{ user: { full_name: string; role: string } }>('auth/me');
  return <><p>{data?.user.full_name ?? 'Administrator'}</p><p>{data?.user.role.replaceAll('_', ' ').toLowerCase() ?? ''}</p></>;
}
