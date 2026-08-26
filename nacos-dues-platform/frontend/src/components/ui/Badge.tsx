import { ReactNode } from "react";
import clsx from "clsx";
import { CheckCircle2, Clock, XCircle, AlertTriangle, RotateCcw, Ban, CircleDot } from "lucide-react";
import { TransactionStatus } from "../../types";

const STATUS_CONFIG: Record<TransactionStatus, { label: string; className: string; icon: ReactNode }> = {
  SUCCESS: { label: "Paid", className: "bg-success-50 text-success-700 border-success-100", icon: <CheckCircle2 className="h-3.5 w-3.5" /> },
  PENDING: { label: "Pending", className: "bg-warn-50 text-warn-600 border-warn-100", icon: <Clock className="h-3.5 w-3.5" /> },
  PROCESSING: { label: "Confirming", className: "bg-warn-50 text-warn-600 border-warn-100", icon: <Clock className="h-3.5 w-3.5" /> },
  INITIATED: { label: "Started", className: "bg-ink-50 text-ink-500 border-ink-100", icon: <CircleDot className="h-3.5 w-3.5" /> },
  FAILED: { label: "Failed", className: "bg-danger-50 text-danger-600 border-danger-100", icon: <XCircle className="h-3.5 w-3.5" /> },
  ABANDONED: { label: "Abandoned", className: "bg-ink-50 text-ink-400 border-ink-100", icon: <Ban className="h-3.5 w-3.5" /> },
  CANCELLED: { label: "Cancelled", className: "bg-ink-50 text-ink-400 border-ink-100", icon: <Ban className="h-3.5 w-3.5" /> },
  REVERSED: { label: "Reversed", className: "bg-danger-50 text-danger-600 border-danger-100", icon: <AlertTriangle className="h-3.5 w-3.5" /> },
  REFUNDED: { label: "Refunded", className: "bg-warn-50 text-warn-600 border-warn-100", icon: <RotateCcw className="h-3.5 w-3.5" /> },
};

export function StatusBadge({ status }: { status: TransactionStatus }) {
  const config = STATUS_CONFIG[status];
  return (
    <span className={clsx("inline-flex items-center gap-1.5 text-xs font-medium px-2.5 py-1 rounded-full border", config.className)}>
      {config.icon}
      {config.label}
    </span>
  );
}

export function Badge({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <span className={clsx("inline-flex items-center gap-1 text-xs font-medium px-2.5 py-1 rounded-full bg-ink-50 text-ink-600 border border-ink-100", className)}>
      {children}
    </span>
  );
}
