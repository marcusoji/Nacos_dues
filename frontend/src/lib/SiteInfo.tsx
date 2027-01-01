import { useSession } from './useSession';

export function AdminWho() {
  const { data } = useSession();
  return <><p>{data?.user.full_name ?? 'Administrator'}</p><p>{data?.user.role.replaceAll('_', ' ').toLowerCase() ?? ''}</p></>;
}
