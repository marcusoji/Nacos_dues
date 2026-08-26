import { useEffect, useState } from "react";
import { FlaskConical, X, GraduationCap, ShieldCheck } from "lucide-react";
import { getPrototypeRole, setPrototypeRole, PROTO_EVENT, ProtoRole } from "../lib/prototype";

/**
 * Temporary prototype-mode switch. Lets the entire frontend be explored
 * without a live backend: choosing a role injects a mock session that
 * passes every route guard. REMOVE BEFORE PROD — it is intentionally
 * visible so it can't be forgotten.
 */
export function PrototypeToggle() {
  const [open, setOpen] = useState(false);
  const [role, setRole] = useState<ProtoRole | null>(getPrototypeRole());

  useEffect(() => {
    const sync = () => setRole(getPrototypeRole());
    window.addEventListener(PROTO_EVENT, sync);
    return () => window.removeEventListener(PROTO_EVENT, sync);
  }, []);

  const pick = (r: ProtoRole | null) => {
    setPrototypeRole(r);
    setOpen(false);
  };

  return (
    <div className="fixed bottom-5 right-5 z-50 font-sans">
      {open && (
        <div className="mb-2 w-64 rounded-xl border border-ink-200 bg-surface-raised shadow-raised overflow-hidden">
          <div className="px-4 py-2.5 text-xs font-semibold uppercase tracking-wider text-ink-400 bg-ink-50">
            Prototype mode
          </div>
          <div className="p-2 space-y-1">
            <Option
              active={role === "STUDENT"}
              icon={<GraduationCap className="h-4 w-4" />}
              label="Student flow"
              onClick={() => pick("STUDENT")}
            />
            <Option
              active={role === "SUPER_ADMIN"}
              icon={<ShieldCheck className="h-4 w-4" />}
              label="Admin flow"
              onClick={() => pick("SUPER_ADMIN")}
            />
            <Option
              active={role === null}
              icon={<X className="h-4 w-4" />}
              label="Off (real auth)"
              onClick={() => pick(null)}
            />
          </div>
        </div>
      )}

      <button
        onClick={() => setOpen((v) => !v)}
        className={`ml-auto flex items-center gap-2 rounded-full px-4 py-2.5 text-sm font-semibold shadow-raised transition-colors ${
          role ? "bg-seal-400 text-ink-950 hover:bg-seal-500" : "bg-ink-900 text-white hover:bg-ink-800"
        }`}
        title="Toggle prototype mode"
      >
        <FlaskConical className="h-4 w-4" />
        {role ? "Prototype: " + (role === "STUDENT" ? "Student" : "Admin") : "Prototype"}
      </button>
    </div>
  );
}

interface OptProps {
  active: boolean;
  icon: React.ReactNode;
  label: string;
  onClick: () => void;
}

function Option({ active, icon, label, onClick }: OptProps) {
  return (
    <button
      onClick={onClick}
      className={`w-full flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
        active ? "bg-accent-50 text-accent-700" : "text-ink-600 hover:bg-ink-50"
      }`}
    >
      {icon}
      {label}
      {active && <span className="ml-auto h-2 w-2 rounded-full bg-accent-500" />}
    </button>
  );
}
