import { ReactNode } from "react";
import clsx from "clsx";

// The receipt/statement-style row: label, dotted leader, value. See
// index.css `.ledger-row` for the underlying styles — this component just
// gives it a typed, reusable API.
export function LedgerRow({ label, value, mono = true, emphasis = false }: { label: string; value: ReactNode; mono?: boolean; emphasis?: boolean }) {
  return (
    <div className="ledger-row">
      <span className="ledger-label">{label}</span>
      <span className="ledger-fill" aria-hidden="true" />
      <span className={clsx("ledger-value", !mono && "font-sans", emphasis && "text-base font-semibold text-ink-900")}>{value}</span>
    </div>
  );
}
