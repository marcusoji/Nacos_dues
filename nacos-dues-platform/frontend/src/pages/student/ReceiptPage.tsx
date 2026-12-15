import { useQuery } from "@tanstack/react-query";
import { useParams, Link } from "react-router-dom";
import { ShieldCheck, Printer, GraduationCap, ExternalLink } from "lucide-react";
import { api } from "../../lib/api";
import { Receipt, formatNaira } from "../../types";
import { Button } from "../../components/ui/Button";
import { LedgerRow } from "../../components/ui/LedgerRow";
import { FullPageSpinner } from "../../components/ui/Spinner";

export default function ReceiptPage() {
  const { id } = useParams();

  const { data, isLoading } = useQuery({
    queryKey: ["receipt", id],
    queryFn: async () => (await api.get<{ receipt: Receipt }>(`/receipts/${id}`)).data.receipt,
  });

  if (isLoading) return <FullPageSpinner />;
  if (!data) return null;

  const verifyUrl = `${window.location.origin}/verify/receipt/${data.receiptNumber}`;

  return (
    <div className="max-w-lg mx-auto">
      <div className="flex justify-end gap-2 mb-4 print:hidden">
        <Button variant="secondary" size="sm" onClick={() => window.print()}>
          <Printer className="h-3.5 w-3.5" /> Print
        </Button>
      </div>

      <div className="bg-white rounded-2xl shadow-raised overflow-hidden print:shadow-none print:rounded-none">
        <div className="bg-ink-900 text-white px-7 py-6 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="h-8 w-8 rounded-lg bg-white/10 flex items-center justify-center">
              <GraduationCap className="h-4.5 w-4.5" />
            </div>
            <span className="font-display font-semibold">NACOS</span>
          </div>
          <div className="flex items-center gap-1.5 text-seal-300 text-xs font-medium">
            <ShieldCheck className="h-4 w-4" />
            Verified
          </div>
        </div>

        <div className="px-7 py-6">
          <p className="text-xs text-ink-400 uppercase tracking-wide">Official Receipt</p>
          <p className="font-mono text-lg font-semibold text-ink-900 mt-0.5">{data.receiptNumber}</p>

          <div className="mt-5 pt-1 divide-y divide-ink-50">
            <LedgerRow label="Student" value={data.student?.fullName ?? "—"} mono={false} />
            <LedgerRow label="Matric Number" value={data.student?.matricNumber ?? "—"} />
            <LedgerRow label="Department" value={data.student?.department.name ?? "—"} mono={false} />
            <LedgerRow label="Faculty" value={data.student?.faculty.name ?? "—"} mono={false} />
          </div>

          <div className="mt-4 pt-1 divide-y divide-ink-50">
            <LedgerRow label="Dues" value={data.dues.title} mono={false} />
            <LedgerRow label="Session" value={data.dues.session.name} mono={false} />
            <LedgerRow label="Payment Method" value={data.transaction?.channel ?? "—"} />
            <LedgerRow label="Payment Date" value={data.transaction?.paidAt ? new Date(data.transaction.paidAt).toLocaleString("en-NG") : "—"} />
            <LedgerRow label="Reference" value={data.transaction?.reference ?? "—"} />
            {data.isBackdated && data.receiptYear ? <LedgerRow label="Receipt year" value={String(data.receiptYear)} /> : null}
            {data.issuedBy ? <LedgerRow label="Issued by" value={data.issuedBy.email} /> : null}
            <LedgerRow label="Amount Paid" value={formatNaira(data.amountKobo)} emphasis />
          </div>

          {data.revokedAt && (
            <div className="mt-4 bg-danger-50 border border-danger-100 rounded-lg px-3 py-2.5 text-xs text-danger-700">
              This receipt was revoked on {new Date(data.revokedAt).toLocaleDateString()}.
            </div>
          )}

          <p className="text-xs text-ink-400 text-center mt-6">Payment verified electronically.</p>

          <div className="mt-5 pt-5 border-t border-dashed border-ink-100 flex items-center justify-between">
            <p className="text-[11px] text-ink-400">Verify this receipt anytime at:</p>
            <a href={verifyUrl} target="_blank" rel="noreferrer" className="text-[11px] font-mono text-accent-600 hover:text-accent-700 flex items-center gap-1">
              {verifyUrl.replace(/^https?:\/\//, "")} <ExternalLink className="h-3 w-3" />
            </a>
          </div>
        </div>
      </div>

      <div className="text-center mt-5 print:hidden">
        <Link to="/dashboard" className="text-sm text-ink-500 hover:text-ink-800">
          ← Back to dashboard
        </Link>
      </div>
    </div>
  );
}
