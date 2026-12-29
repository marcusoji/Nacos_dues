import type { ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useSession } from './useSession';

/** Keeps signed-out people and the wrong role off student and admin pages. The server checks every request too. */
export function Guard({ children }: { children: ReactNode }) {
  const { pathname } = useLocation();
  const area = pathname.startsWith('/student/') ? 'student' : pathname.startsWith('/admin/') ? 'admin' : null;
  const session = useSession();
  if (!area) return <>{children}</>;
  if (!session.data && !session.error) return <div aria-busy="true" />;
  const role = session.data?.user.role ?? null;
  const ok = role && (area === 'student') === (role === 'STUDENT');
  if (ok && session.data!.user.must_change_password && pathname !== '/admin/settings' && pathname !== '/admin/log-out') return <Navigate to="/admin/settings" replace />;
  return ok ? <>{children}</> : <Navigate to={area === 'student' ? '/log-in' : '/admin-login'} replace />;
}
