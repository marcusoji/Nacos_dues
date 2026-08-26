import { useState } from "react";
import { useParams, Link } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, AlertTriangle, Clock } from "lucide-react";
import { api, getApiErrorMessage } from "../../lib/api";
import { formatNaira, TransactionStatus } from "../../types";
import { Card, CardHeader, CardTitle, CardDescription } from "../../components/ui/Card";
import { Button } from "../../components/ui/Button";
import { Input, Select } from "../../components/ui/Input";
import { StatusBadge } from "../../components/ui/Badge";
import { LedgerRow } from "../../components/ui/LedgerRow";
import { FullPageSpinner } from "../../components/ui/Spinner";
import { useAuth } from "../../contexts/AuthContext";
import { PERMISSIONS } from "../../constants/permissions";

interface EventRow {
  id: string;
  eventType: string;
  fromStatus: string | null;
  toStatus: string | null;
  createdAt: string;
  payload: unknown;
}
interface TransactionDetail {
  id: string;
  reference: string;
  status: TransactionStatus;
  amountKobo: string;
  channel: string | null;
  paystackReference: string | null;
  gatewayResponse: string | null;
  paidAt: string | null;
  createdAt: string;
  correctionReason: string | null;
  student: { fullName: string; matricNumber: string; department: { name: string } };
  dues: { title: string };
  receipt: { receiptNumber: string } | null;
  events: EventRow[];
}

const CORRECTABLE_TARGETS: TransactionStatus[] = ["SUCCESS", "FAILED", "REVERSED", "REFUNDED", "CANCELLED"];

export default function TransactionDetailPage() {
  const { id } = useParams();
  const { hasPermission } = useAuth();
  const qc = useQueryClient();
  const [showCorrection, setShowCorrection] = useState(false);
  const [newStatus, setNewStatus] = useState<TransactionStatus>("SUCCESS");
  const [reason, setReason] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  const { data, isLoading } = useQuery({
    queryKey: ["admin-transaction", id],
    queryFn: async () => (await api.get<{ transaction: TransactionDetail }>(`/payments/admin/transactions/${id}`)).data.transaction,
  });

  const correct = useMutation({
    mutationFn: async () => api.post(`/payments/admin/transactions/${id}/correct`, { newStatus, reason, confirmPassword }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["admin-transaction", id] });
      setShowCorrection(false);
      setReason("");
      setConfirmPassword("");
    },
  });

  if (isLoading) return <FullPageSpinner />;
  if (!data) return null;

  return (
    <div className="max-w-3xl space-y-5">
      <Link to="/admin/transactions" className="flex items-center gap-1.5 text-sm text-ink-500 hover:text-ink-800 w-fit">
        <ArrowLeft className="h-3.5 w-3.5" /> Back to transactions
      </Link>

      <Card>
        <div className="flex items-start justify-between">
          <div>
            <p className="text-sm text-ink-500">{data.student.fullName}</p>
            <p className="font-mono text-xs text-ink-400 mb-2">{data.student.matricNumber} · {data.student.department.name}</p>
            <p className="font-display text-2xl font-semibold text-ink-900">{formatNaira(data.amountKobo)}</p>
          </div>
          <StatusBadge status={data.status} />
        </div>

        <div className="mt-5 pt-5 border-t border-ink-50 divide-y divide-ink-50">
          <LedgerRow label="Dues" value={data.dues.title} mono={false} />
          <LedgerRow label="Reference" value={data.reference} />
          <LedgerRow label="Paystack Reference" value={data.paystackReference ?? "—"} />
          <LedgerRow label="Channel" value={data.channel ?? "—"} />
          <LedgerRow label="Gateway Response" value={data.gatewayResponse ?? "—"} mono={false} />
          <LedgerRow label="Paid At" value={data.paidAt ? new Date(data.paidAt).toLocaleString("en-NG") : "—"} />
          <LedgerRow label="Receipt" value={data.receipt?.receiptNumber ?? "Not issued"} />
        </div>

        {data.correctionReason && (
          <div className="mt-4 flex items-start gap-2.5 bg-warn-50 border border-warn-100 rounded-lg px-3.5 py-3 text-sm text-warn-800">
            <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
            <div>
              <p className="font-medium">Manually corrected</p>
              <p className="text-xs mt-0.5">{data.correctionReason}</p>
            </div>
          </div>
        )}

        {hasPermission(PERMISSIONS.TRANSACTIONS_CORRECT) && !showCorrection && (
          <Button variant="secondary" size="sm" className="mt-4" onClick={() => setShowCorrection(true)}>
            Manually Correct Status
          </Button>
        )}

        {showCorrection && (
          <div className="mt-4 pt-4 border-t border-ink-100 space-y-3">
            <p className="text-xs text-ink-500 bg-ink-50 rounded-lg px-3 py-2">
              Manual corrections are fully audited and require your password. Use this only when you've confirmed the true state directly with
              Paystack.
            </p>
            <Select label="New status" value={newStatus} onChange={(e) => setNewStatus(e.target.value as TransactionStatus)}>
              {CORRECTABLE_TARGETS.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </Select>
            <Input label="Reason (required, min. 10 characters)" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Confirmed successful transfer directly in Paystack dashboard, ref #..." />
            <Input label="Confirm your password" type="password" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} />
            {correct.isError && <p className="text-sm text-danger-600">{getApiErrorMessage(correct.error)}</p>}
            <div className="flex gap-2">
              <Button
                size="sm"
                variant="danger"
                onClick={() => correct.mutate()}
                isLoading={correct.isPending}
                disabled={reason.trim().length < 10 || !confirmPassword}
              >
                Confirm Correction
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setShowCorrection(false)}>
                Cancel
              </Button>
            </div>
          </div>
        )}
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Event Timeline</CardTitle>
          <CardDescription>Every state change this transaction has gone through.</CardDescription>
        </CardHeader>
        <div className="space-y-0">
          {data.events.map((e, i) => (
            <div key={e.id} className="flex gap-3 pb-4 last:pb-0">
              <div className="flex flex-col items-center">
                <div className="h-2 w-2 rounded-full bg-accent-500 mt-1.5 shrink-0" />
                {i < data.events.length - 1 && <div className="w-px flex-1 bg-ink-100 mt-1" />}
              </div>
              <div className="pb-1">
                <p className="text-sm text-ink-800">
                  <span className="font-medium">{e.eventType.replace(/_/g, " ")}</span>
                  {e.fromStatus && e.toStatus && (
                    <span className="text-ink-400">
                      {" "}
                      — {e.fromStatus} → {e.toStatus}
                    </span>
                  )}
                </p>
                <p className="text-xs text-ink-400 flex items-center gap-1 mt-0.5">
                  <Clock className="h-3 w-3" /> {new Date(e.createdAt).toLocaleString("en-NG")}
                </p>
              </div>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}
