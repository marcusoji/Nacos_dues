import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ReceiptText, X } from "lucide-react";
import { api, getApiErrorMessage } from "../../lib/api";
import { formatNaira } from "../../types";
import { Card, CardHeader, CardTitle, CardDescription } from "../../components/ui/Card";
import { Button } from "../../components/ui/Button";
import { Input } from "../../components/ui/Input";
import { Badge } from "../../components/ui/Badge";
import { EmptyState } from "../../components/ui/EmptyState";
import { Skeleton } from "../../components/ui/Skeleton";
import { useSessionSelector } from "../../hooks/useSessionSelector";

interface PendingTransaction {
  id: string;
  reference: string;
  amountKobo: string;
  paidAt: string | null;
  provider: string;
  student: { fullName: string; matricNumber: string; department: { name: string }; faculty: { name: string } };
  dues: { title: string; session: { id: string; name: string; startDate: string } };
}

interface IssuedReceipt {
  id: string;
  receiptNumber: string;
  amountKobo: string;
  issuedAt: string;
  receiptYear: number;
  isBackdated: boolean;
  student: { fullName: string; matricNumber: string };
  dues: { title: string; session: { name: string } };
  issuedBy?: { email: string } | null;
}

export default function ReceiptIssuancePage() {
  const qc = useQueryClient();
  const { sessionId, SessionSelector } = useSessionSelector();
  const [active, setActive] = useState<PendingTransaction | null>(null);

  const pending = useQuery({
    queryKey: ["receipts-pending", sessionId],
    queryFn: async () =>
      (
        await api.get<{ items: PendingTransaction[]; total: number }>("/receipts/admin/pending", {
          params: { sessionId, page: 1, pageSize: 50 },
        })
      ).data,
    enabled: Boolean(sessionId),
  });

  const issued = useQuery({
    queryKey: ["receipts-issued", sessionId],
    queryFn: async () =>
      (
        await api.get<{ items: IssuedReceipt[]; total: number }>("/receipts/admin/issued", {
          params: { sessionId, page: 1, pageSize: 25 },
        })
      ).data,
    enabled: Boolean(sessionId),
  });

  const issue = useMutation({
    mutationFn: async (input: { receiptYear: string; reason: string; confirmPassword: string }) =>
      api.post("/receipts/admin/issue", {
        transactionId: active?.id,
        sessionId: active?.dues.session.id,
        receiptYear: input.receiptYear ? Number(input.receiptYear) : undefined,
        reason: input.reason,
        confirmPassword: input.confirmPassword,
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["receipts-pending"] });
      qc.invalidateQueries({ queryKey: ["receipts-issued"] });
      setActive(null);
    },
  });

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="font-display text-2xl font-semibold text-ink-900">Receipt Issuance</h1>
          <p className="text-sm text-ink-500 mt-1">
            Only admins explicitly granted the receipt-issuing permission can use this page. Set the year to issue a receipt
            for a previous session.
          </p>
        </div>
        <SessionSelector />
      </div>

      <Card className="!p-0 overflow-hidden">
        <CardHeader className="px-5 pt-5">
          <CardTitle>Successful payments without a receipt</CardTitle>
          <CardDescription>{pending.data ? `${pending.data.total} awaiting a receipt` : "Loading…"}</CardDescription>
        </CardHeader>
        {pending.isLoading ? (
          <div className="p-5 space-y-2">
            {[...Array(4)].map((_, i) => (
              <Skeleton key={i} className="h-12 w-full" />
            ))}
          </div>
        ) : !pending.data || pending.data.items.length === 0 ? (
          <EmptyState icon={<ReceiptText className="h-6 w-6" />} title="All caught up" description="Every successful payment in this session has a receipt." />
        ) : (
          <div className="divide-y divide-ink-50">
            {pending.data.items.map((tx) => (
              <div key={tx.id} className="px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-medium text-ink-800">
                    {tx.student.fullName} <span className="text-ink-400 font-normal">· {tx.student.matricNumber}</span>
                  </p>
                  <p className="text-xs text-ink-500 mt-0.5">
                    {tx.dues.title} · {formatNaira(tx.amountKobo)} · {tx.provider === "OFFLINE" ? "Bank/transfer" : "Paystack"}
                  </p>
                  <p className="text-xs text-ink-400 mt-0.5">
                    Ref {tx.reference} · paid {tx.paidAt ? new Date(tx.paidAt).toLocaleDateString() : "—"}
                  </p>
                </div>
                <Button size="sm" variant="secondary" onClick={() => setActive(tx)}>
                  <ReceiptText className="h-4 w-4" /> Issue receipt
                </Button>
              </div>
            ))}
          </div>
        )}
      </Card>

      {active && (
        <IssuePanel
          transaction={active}
          isPending={issue.isPending}
          error={issue.isError ? getApiErrorMessage(issue.error) : null}
          onClose={() => setActive(null)}
          onSubmit={(input) => issue.mutate(input)}
        />
      )}

      <Card className="!p-0 overflow-hidden">
        <CardHeader className="px-5 pt-5">
          <CardTitle>Recently issued</CardTitle>
          <CardDescription>Manual and automatic receipts for this session.</CardDescription>
        </CardHeader>
        {!issued.data || issued.data.items.length === 0 ? (
          <p className="px-5 py-6 text-sm text-ink-400">No receipts issued for this session yet.</p>
        ) : (
          <div className="divide-y divide-ink-50">
            {issued.data.items.map((r) => (
              <div key={r.id} className="px-5 py-3.5 flex items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-mono font-medium text-ink-800">{r.receiptNumber}</p>
                  <p className="text-xs text-ink-400 mt-0.5">
                    {r.student.fullName} · {r.student.matricNumber} · {formatNaira(r.amountKobo)}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  {r.isBackdated && <Badge className="bg-warn-50 text-warn-700 border-warn-100">Backdated {r.receiptYear}</Badge>}
                  <Badge>{r.issuedBy ? `Manual · ${r.issuedBy.email}` : "Automatic"}</Badge>
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}

function IssuePanel({
  transaction,
  isPending,
  error,
  onClose,
  onSubmit,
}: {
  transaction: PendingTransaction;
  isPending: boolean;
  error: string | null;
  onClose: () => void;
  onSubmit: (input: { receiptYear: string; reason: string; confirmPassword: string }) => void;
}) {
  const sessionYear = new Date(transaction.dues.session.startDate).getFullYear().toString();
  const [receiptYear, setReceiptYear] = useState(sessionYear);
  const [reason, setReason] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  return (
    <Card className="border-accent-100">
      <CardHeader className="flex flex-row items-center justify-between !mb-4">
        <div>
          <CardTitle>Issue receipt for {transaction.student.fullName}</CardTitle>
          <CardDescription>
            {transaction.dues.title} · {formatNaira(transaction.amountKobo)}
          </CardDescription>
        </div>
        <button onClick={onClose} className="text-ink-400 hover:text-ink-700">
          <X className="h-5 w-5" />
        </button>
      </CardHeader>
      <div className="grid sm:grid-cols-2 gap-3">
        <Input label="Receipt year" type="number" value={receiptYear} onChange={(e) => setReceiptYear(e.target.value)} />
        <Input label="Confirm your password" type="password" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} />
      </div>
      <div className="mt-3">
        <Input label="Reason (recorded in the audit log)" value={reason} onChange={(e) => setReason(e.target.value)} />
      </div>
      {error && <p className="text-sm text-danger-600 mt-3">{error}</p>}
      <div className="mt-4">
        <Button onClick={() => onSubmit({ receiptYear, reason, confirmPassword })} isLoading={isPending} disabled={!confirmPassword || reason.trim().length < 10}>
          <ReceiptText className="h-4 w-4" /> Issue receipt
        </Button>
      </div>
    </Card>
  );
}
