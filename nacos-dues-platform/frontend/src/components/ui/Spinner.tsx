import { Loader2 } from "lucide-react";
import clsx from "clsx";

export function Spinner({ className }: { className?: string }) {
  return <Loader2 className={clsx("animate-spin text-accent-500", className)} />;
}

export function FullPageSpinner({ label }: { label?: string }) {
  return (
    <div className="min-h-screen flex flex-col items-center justify-center gap-3 bg-surface">
      <Spinner className="h-7 w-7" />
      {label && <p className="text-sm text-ink-500">{label}</p>}
    </div>
  );
}
