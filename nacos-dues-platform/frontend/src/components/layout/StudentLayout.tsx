import { NavLink, Outlet } from "react-router-dom";
import type { ReactNode } from "react";
import { LayoutDashboard, History, LogOut, Landmark } from "lucide-react";
import { useAuth } from "../../contexts/AuthContext";
import { BrandMark } from "../ui/BrandMark";

export function StudentLayout() {
  const { user, logout } = useAuth();

  return (
    <div className="min-h-screen bg-surface">
      <header className="border-b border-ink-100 bg-surface-raised sticky top-0 z-20">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <BrandMark size="md" />

          <nav className="hidden sm:flex items-center gap-1">
            <NavItem to="/dashboard" icon={<LayoutDashboard className="h-4 w-4" />} label="Dashboard" />
            <NavItem to="/history" icon={<History className="h-4 w-4" />} label="History" />
            <NavItem to="/offline-payment" icon={<Landmark className="h-4 w-4" />} label="Bank Payment" />
          </nav>

          <div className="flex items-center gap-3">
            <div className="hidden sm:block text-right">
              <p className="text-sm font-medium text-ink-800 leading-tight">{user?.student?.fullName}</p>
              <p className="text-xs font-mono text-ink-400 leading-tight">{user?.student?.matricNumber}</p>
            </div>
            <button
              onClick={() => logout()}
              className="p-2 rounded-lg text-ink-400 hover:text-ink-700 hover:bg-ink-50 transition-colors"
              aria-label="Log out"
              title="Log out"
            >
              <LogOut className="h-4.5 w-4.5" />
            </button>
          </div>
        </div>
        <nav className="sm:hidden flex items-center gap-1 px-4 pb-2">
          <NavItem to="/dashboard" icon={<LayoutDashboard className="h-4 w-4" />} label="Dashboard" />
          <NavItem to="/history" icon={<History className="h-4 w-4" />} label="History" />
          <NavItem to="/offline-payment" icon={<Landmark className="h-4 w-4" />} label="Bank" />
        </nav>
      </header>

      <main className="max-w-5xl mx-auto px-4 sm:px-6 py-8">
        <Outlet />
      </main>
    </div>
  );
}

function NavItem({ to, icon, label }: { to: string; icon: ReactNode; label: string }) {
  return (
    <NavLink
      to={to}
      className={({ isActive }) =>
        `flex items-center gap-1.5 text-sm font-medium px-3 py-2 rounded-lg transition-colors ${
          isActive ? "bg-accent-50 text-accent-700" : "text-ink-500 hover:text-ink-800 hover:bg-ink-50"
        }`
      }
    >
      {icon}
      {label}
    </NavLink>
  );
}
