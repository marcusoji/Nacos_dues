import { createContext, ReactNode, useContext, useEffect, useState, useCallback } from "react";
import { api } from "../lib/api";
import { getPrototypeRole, getPrototypeSession, PROTO_EVENT } from "../lib/prototype";

interface CurrentUser {
  id: string;
  email: string;
  mfaEnabled: boolean;
  student?: { id: string; fullName: string; matricNumber: string } | null;
}

interface AuthState {
  user: CurrentUser | null;
  roles: string[];
  permissions: string[];
  isLoading: boolean;
  isAuthenticated: boolean;
  isStudent: boolean;
  isAdmin: boolean;
  hasPermission: (permission: string) => boolean;
  refetch: () => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthState | undefined>(undefined);

const ADMIN_ROLES = ["ADMIN", "SUPER_ADMIN", "FINANCE_OFFICER"];

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<CurrentUser | null>(null);
  const [roles, setRoles] = useState<string[]>([]);
  const [permissions, setPermissions] = useState<string[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  const applyPrototypeSession = useCallback(() => {
    const role = getPrototypeRole();
    if (!role) {
      setUser(null);
      setRoles([]);
      setPermissions([]);
      return;
    }
    const session = getPrototypeSession(role);
    setUser(session.user);
    setRoles(session.roles);
    setPermissions(session.permissions);
    setIsLoading(false);
  }, []);

  const fetchMe = useCallback(async () => {
    try {
      const { data } = await api.get("/auth/me");
      setUser(data.user);
      setRoles(data.roles ?? []);
      setPermissions(data.permissions ?? []);
    } catch {
      applyPrototypeSession();
    } finally {
      setIsLoading(false);
    }
  }, [applyPrototypeSession]);

  useEffect(() => {
    fetchMe();
    window.addEventListener(PROTO_EVENT, applyPrototypeSession);
    return () => window.removeEventListener(PROTO_EVENT, applyPrototypeSession);
  }, [fetchMe, applyPrototypeSession]);

  const logout = useCallback(async () => {
    await api.post("/auth/logout").catch(() => undefined);
    setUser(null);
    setRoles([]);
    setPermissions([]);
  }, []);

  const value: AuthState = {
    user,
    roles,
    permissions,
    isLoading,
    isAuthenticated: Boolean(user),
    isStudent: roles.includes("STUDENT"),
    isAdmin: roles.some((r) => ADMIN_ROLES.includes(r)),
    hasPermission: (permission: string) => permissions.includes(permission),
    refetch: fetchMe,
    logout,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within an AuthProvider");
  return ctx;
}
