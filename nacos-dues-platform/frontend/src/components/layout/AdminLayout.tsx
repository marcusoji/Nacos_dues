import { NavLink, Outlet } from "react-router-dom";
import type { ReactNode } from "react";
import {
  LayoutDashboard,
  Users,
  Receipt,
  Wallet,
  GitCompareArrows,
  FileBarChart,
  ScrollText,
  ShieldAlert,
  UserCog,
  Settings,
  LogOut,
  GraduationCap,
  Landmark,
  ReceiptText,
  BookOpenCheck,
} from "lucide-react";
import { useAuth } from "../../contexts/AuthContext";
import { BrandMark } from "../ui/BrandMark";
import { PERMISSIONS } from "../../constants/permissions";

interface NavItemDef {
  to: string;
  icon: ReactNode;
  label: string;
  permission?: string;
  roleOnly?: string;
}

export function AdminLayout() {
  const { user, roles, hasPermission, logout } = useAuth();

  const navItems: NavItemDef[] = [
    { to: "/admin", icon: <LayoutDashboard className="h-4.5 w-4.5" />, label: "Overview" },
    { to: "/admin/students", icon: <Users className="h-4.5 w-4.5" />, label: "Students", permission: PERMISSIONS.STUDENTS_VIEW },
    { to: "/admin/dues", icon: <Wallet className="h-4.5 w-4.5" />, label: "Dues & Sessions", permission: PERMISSIONS.DUES_VIEW },
    { to: "/admin/transactions", icon: <Receipt className="h-4.5 w-4.5" />, label: "Transactions", permission: PERMISSIONS.TRANSACTIONS_VIEW },
    { to: "/admin/reconciliation", icon: <GitCompareArrows className="h-4.5 w-4.5" />, label: "Reconciliation", permission: PERMISSIONS.TRANSACTIONS_RECONCILE },
    { to: "/admin/offline-payments", icon: <Landmark className="h-4.5 w-4.5" />, label: "Offline Payments", permission: PERMISSIONS.OFFLINE_PAYMENTS_VIEW },
    { to: "/admin/graduates", icon: <GraduationCap className="h-4.5 w-4.5" />, label: "Graduates", permission: PERMISSIONS.GRADUATES_VIEW },
    { to: "/admin/receipts", icon: <ReceiptText className="h-4.5 w-4.5" />, label: "Receipt Issuance", permission: PERMISSIONS.RECEIPTS_ISSUE },
    { to: "/admin/statement", icon: <BookOpenCheck className="h-4.5 w-4.5" />, label: "Statement of Account", permission: PERMISSIONS.STATEMENTS_VIEW },
    { to: "/admin/reports", icon: <FileBarChart className="h-4.5 w-4.5" />, label: "Reports", permission: PERMISSIONS.REPORTS_VIEW },
    { to: "/admin/audit-logs", icon: <ScrollText className="h-4.5 w-4.5" />, label: "Audit Logs", permission: PERMISSIONS.AUDIT_VIEW },
    { to: "/admin/security", icon: <ShieldAlert className="h-4.5 w-4.5" />, label: "Security", permission: PERMISSIONS.SECURITY_VIEW },
    { to: "/admin/admins", icon: <UserCog className="h-4.5 w-4.5" />, label: "Administrators", roleOnly: "SUPER_ADMIN" },
    { to: "/admin/settings", icon: <Settings className="h-4.5 w-4.5" />, label: "Settings", roleOnly: "SUPER_ADMIN" },
  ];

  const visibleItems = navItems.filter((item) => {
    if (item.permission && !hasPermission(item.permission)) return false;
    if (item.roleOnly && !roles.includes(item.roleOnly)) return false;
    return true;
  });

  return (
    <div className="min-h-screen bg-surface flex">
      <aside className="w-64 shrink-0 bg-ink-900 text-white flex flex-col fixed inset-y-0">
        <div className="h-16 flex items-center px-5 border-b border-white/10">
          <BrandMark size="sm" subtitle="Admin Console" onDark />
        </div>

        <nav className="flex-1 overflow-y-auto py-4 px-3 space-y-0.5">
          {visibleItems.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.to === "/admin"}
              className={({ isActive }) =>
                `flex items-center gap-3 text-sm font-medium px-3 py-2.5 rounded-lg transition-colors ${
                  isActive ? "bg-white/10 text-white" : "text-ink-300 hover:text-white hover:bg-white/5"
                }`
              }
            >
              {item.icon}
              {item.label}
            </NavLink>
          ))}
        </nav>

        <div className="p-3 border-t border-white/10">
          <div className="flex items-center justify-between px-3 py-2">
            <div className="min-w-0">
              <p className="text-sm font-medium truncate">{user?.email}</p>
              <p className="text-[11px] text-ink-300">{roles.join(", ")}</p>
            </div>
            <button onClick={() => logout()} className="p-1.5 rounded-lg text-ink-300 hover:text-white hover:bg-white/10 shrink-0" aria-label="Log out">
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </aside>

      <div className="flex-1 ml-64">
        <main className="p-6 sm:p-8 max-w-[1400px] mx-auto">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
