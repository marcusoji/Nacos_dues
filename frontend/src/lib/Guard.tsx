import { useEffect, useState, type ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { apiClient } from '../api/client';

/** Keeps signed-out people and the wrong role off student and admin pages. The server checks every request too. */
export function Guard({ children }: { children: ReactNode }) {
  const { pathname } = useLocation();
  const area = pathname.startsWith('/student/') ? 'student' : pathname.startsWith('/admin/') ? 'admin' : null;
  const [seen, setSeen] = useState<{ path: string; role: string | null; temp?: number }>();
  useEffect(() => {
    if (area) apiClient.request<{ user: { role: string; must_change_password: number } }>('auth/me').then((r) => setSeen({ path: pathname, role: r.user.role, temp: r.user.must_change_password }), () => setSeen({ path: pathname, role: null }));
  }, [area, pathname]);
  if (!area) return <>{children}</>;
  if (seen?.path !== pathname) return <div aria-busy="true" />;
  const ok = seen.role && (area === 'student') === (seen.role === 'STUDENT');
  if (ok && seen.temp && pathname !== '/admin/settings' && pathname !== '/admin/log-out') return <Navigate to="/admin/settings" replace />;
  return ok ? <>{children}</> : <Navigate to={area === 'student' ? '/log-in' : '/admin-login'} replace />;
}
