import { useState } from "react";
import type { ReactNode, FormEvent } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ShieldCheck, ShieldX, ShieldAlert, GraduationCap, Search } from "lucide-react";
import { api } from "../../lib/api";
import { PublicReceiptVerification, formatNaira } from "../../types";
import { Button } from "../../components/ui/Button";
import { Input } from "../../components/ui/Input";
import { LedgerRow } from "../../components/ui/LedgerRow";
import { FullPageSpinner } from "../../components/ui/Spinner";

export default function ReceiptVerifyPage() {
  const { receiptNumber } = useParams();
  const navigate = useNavigate();
  const [searchValue, setSearchValue] = useState(receiptNumber ?? "");

  const { data, isLoading, isFetching } = useQuery({
    queryKey: ["verify-receipt", receiptNumber],
    queryFn: async () => (await api.get<PublicReceiptVerification>(`/verify/receipt/${encodeURIComponent(receiptNumber!)}`)).data,
    enabled: Boolean(receiptNumber),
  });

  const onSearch = (e: FormEvent) => {
    e.preventDefault();
    if (searchValue.trim()) navigate(`/verify/receipt/${encodeURIComponent(searchValue.trim())}`);
  };

  return (
    <div className="min-h-screen bg-ink-950 flex flex-col items-center px-4 py-14">
      <div className="flex items-center gap-2.5 mb-10">
        <div className="h-9 w-9 rounded-lg bg-white/10 flex items-center justify-center">
          <GraduationCap className="h-5 w-5 text-white" strokeWidth={2.2} />
        </div>
        <span className="font-display font-semibold text-white">NACOS Dues</span>
      </div>

      <form onSubmit={onSearch} className="w-full max-w-md flex gap-2 mb-8">
        <input
          value={searchValue}
          onChange={(e) => setSearchValue(e.target.value)}
          placeholder="Enter receipt number (e.g. NACOS-2026-000123)"
          className="flex-1 rounded-lg border border-white/15 bg-white/5 px-3.5 py-2.5 text-sm font-mono text-white placeholder:text-ink-400 focus:outline-none focus:ring-2 focus:ring-accent-500"
        />
        <Button type="submit" variant="secondary" className="!bg-white/10 !border-white/15 !text-white hover:!bg-white/15">
          <Search className="h-4 w-4" />
        </Button>
      </form>

      {!receiptNumber && (
        <p className="text-ink-400 text-sm text-center max-w-sm">Enter a receipt number above to verify it was genuinely issued by NACOS.</p>
      )}

      {receiptNumber && (isLoading || isFetching) && (
        <div className="mt-4">
          <FullPageSpinner />
        </div>
      )}

      {receiptNumber && !isLoading && data && (
        <div className="w-full max-w-md animate-fade-up">
          {data.found && data.status === "VERIFIED" && (
            <div className="bg-white rounded-2xl overflow-hidden shadow-raised">
              <div className="bg-success-50 border-b border-success-100 px-6 py-6 text-center">
                <div className="h-12 w-12 rounded-full bg-success-500 text-white flex items-center justify-center mx-auto mb-3 animate-check-pop">
                  <ShieldCheck className="h-6 w-6" />
                </div>
                <p className="font-display text-lg font-semibold text-success-800">Payment Verified</p>
                <p className="text-xs text-success-700 mt-0.5">Payment verified electronically</p>
              </div>
              <div className="px-6 py-5 divide-y divide-ink-50">
                <LedgerRow label="Receipt Number" value={data.receiptNumber} />
                <LedgerRow label="Student" value={data.studentName} mono={false} />
                <LedgerRow label="Matric Number" value={data.matricNumber} />
                <LedgerRow label="Dues" value={data.duesTitle} mono={false} />
                <LedgerRow label="Session" value={data.session} mono={false} />
                <LedgerRow label="Amount" value={formatNaira(data.amountKobo ?? "0")} emphasis />
                <LedgerRow label="Payment Method" value={data.paymentMethod ?? "—"} />
                <LedgerRow label="Payment Date" value={data.paymentDate ? new Date(data.paymentDate).toLocaleDateString("en-NG", { year: "numeric", month: "short", day: "numeric" }) : "—"} />
              </div>
            </div>
          )}

          {data.found && data.status === "REVOKED" && (
            <StatusCard
              icon={<ShieldAlert className="h-6 w-6" />}
              tone="warn"
              title="Receipt No Longer Valid"
              description="This receipt was issued but has since been revoked (e.g. the payment was reversed or refunded)."
            />
          )}

          {!data.found && (
            <StatusCard
              icon={<ShieldX className="h-6 w-6" />}
              tone="danger"
              title="Receipt Not Found"
              description="We couldn't find a receipt with that number. Double-check it and try again."
            />
          )}
        </div>
      )}
    </div>
  );
}

function StatusCard({ icon, tone, title, description }: { icon: ReactNode; tone: "warn" | "danger"; title: string; description: string }) {
  const toneClasses = tone === "warn" ? { bg: "bg-warn-50", border: "border-warn-100", circle: "bg-warn-500", text: "text-warn-800" } : { bg: "bg-danger-50", border: "border-danger-100", circle: "bg-danger-500", text: "text-danger-800" };
  return (
    <div className="bg-white rounded-2xl overflow-hidden shadow-raised">
      <div className={`${toneClasses.bg} border-b ${toneClasses.border} px-6 py-8 text-center`}>
        <div className={`h-12 w-12 rounded-full ${toneClasses.circle} text-white flex items-center justify-center mx-auto mb-3`}>{icon}</div>
        <p className={`font-display text-lg font-semibold ${toneClasses.text}`}>{title}</p>
        <p className="text-sm text-ink-500 mt-2 max-w-xs mx-auto">{description}</p>
      </div>
    </div>
  );
}
