import { Navigate, Outlet, useLocation } from "react-router-dom";
import { useAuth } from "../contexts/AuthContext";
import { FullPageSpinner } from "./ui/Spinner";

export function RequireAuth() {
  const { isAuthenticated, isLoading } = useAuth();
  const location = useLocation();
  if (isLoading) return <FullPageSpinner />;
  if (!isAuthenticated) return <Navigate to="/login" state={{ from: location }} replace />;
  return <Outlet />;
}

export function RequireStudent() {
  const { isStudent, isLoading, isAuthenticated } = useAuth();
  if (isLoading) return <FullPageSpinner />;
  if (!isAuthenticated) return <Navigate to="/login" replace />;
  if (!isStudent) return <Navigate to="/admin" replace />;
  return <Outlet />;
}

export function RequireAdmin() {
  const { isAdmin, isLoading, isAuthenticated } = useAuth();
  if (isLoading) return <FullPageSpinner />;
  if (!isAuthenticated) return <Navigate to="/admin/login" replace />;
  if (!isAdmin) return <Navigate to="/dashboard" replace />;
  return <Outlet />;
}

export function RequirePermission({ permission }: { permission: string }) {
  const { hasPermission, isLoading } = useAuth();
  if (isLoading) return <FullPageSpinner />;
  if (!hasPermission(permission)) return <Navigate to="/admin" replace />;
  return <Outlet />;
}
