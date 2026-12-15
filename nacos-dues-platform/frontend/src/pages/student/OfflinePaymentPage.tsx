import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Landmark, CheckCircle2, Clock, XCircle, AlertCircle } from "lucide-react";
import { api, getApiErrorMessage } from "../../lib/api";
import { Card, CardHeader, CardTitle, CardDescription } from "../../components/ui/Card";
import { Button } from "../../components/ui/Button";
import { Input } from "../../components/ui/Input";
import { Badge } from "../../components/ui/Badge";
import { EmptyState } from "../../components/ui/EmptyState";
import { formatNaira, OfflinePaymentClaim, DashboardSummary } from "../../types";

const STATUS_STYLE: Record<string, string> = {
  PENDING: "bg-warn-50 text-warn-700 border-warn-100",
  APPROVED: "bg-success-50 text-success-700 border-success-100",
  REJECTED: "bg-danger-50 text-danger-700 border-danger-100",
};

export default function OfflinePaymentPage() {
  const qc = useQueryClient();
  const [paymentDate, setPaymentDate] = useState("");
  const [bankName, setBankName] = useState("");
  const [depositorName, setDepositorName] = useState("");
  const [paymentReference, setPaymentReference] = useState("");
  const [notes, setNotes] = useState("");

  const { data: dashboard } = useQuery({
    queryKey: ["dashboard"],
    queryFn: async () => (await api.get<DashboardSummary>("/students/me/dashboard")).data,
  });

  const { data: claims, isLoading } = useQuery({
    queryKey: ["offline-claims"],
    queryFn: async () => (await api.get<{ claims: OfflinePaymentClaim[] }>("/offline-payments/me")).data.claims,
  });

  const submit = useMutation({
    mutationFn: async () =>
      api.post("/offline-payments", {
        paymentDate,
        bankName,
        depositorName,
        paymentReference,
        notes: notes || undefined,
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["offline-claims"] });
      setPaymentDate("");
      setBankName("");
      setDepositorName("");
      setPaymentReference("");
      setNotes("");
    },
  });

  const hasPending = claims?.some((c) => c.status === "PENDING") ?? false;
  const alreadyPaid = dashboard?.isPaid ?? false;
  const canSubmit = Boolean(dashboard?.dues) && !hasPending && !alreadyPaid && dashboard?.canPay !== false;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-semibold text-ink-900">Bank / Transfer Payment</h1>
        <p className="text-sm text-ink-500 mt-1">
          Already paid at the bank or by direct transfer? Submit the details here. A finance officer will screen and clear it,
          then your receipt becomes available.
        </p>
      </div>

      {dashboard?.isGraduate && (
        <Card className={dashboard.hasExtension ? "bg-accent-50 border-accent-100" : "bg-ink-50 border-ink-100"}>
          <div className="flex items-start gap-3">
            {dashboard.hasExtension ? <Clock className="h-5 w-5 text-accent-600 shrink-0 mt-0.5" /> : <CheckCircle2 className="h-5 w-5 text-ink-500 shrink-0 mt-0.5" />}
            <div>
              <p className="text-sm font-medium text-ink-800">
                {dashboard.hasExtension ? "Graduate with an approved extension" : "You have graduated"}
              </p>
              <p className="text-xs text-ink-500 mt-1">
                {dashboard.hasExtension
                  ? `You can still pay dues for ${dashboard.extensionSession?.name ?? "your extension session"}.`
                  : "Your 400 level dues are complete, so no further payment is expected."}
              </p>
            </div>
          </div>
        </Card>
      )}

      {dashboard?.canPay === false && dashboard.paymentBlockedReason && (
        <Card className="bg-danger-50 border-danger-100">
          <div className="flex items-start gap-3">
            <AlertCircle className="h-5 w-5 text-danger-600 shrink-0 mt-0.5" />
            <p className="text-sm text-danger-800">
              {dashboard.paymentBlockedReason === "SUSPENDED"
                ? "Your student record is suspended. Contact the NACOS secretariat before making a payment."
                : dashboard.paymentBlockedReason === "WITHDRAWN"
                  ? "Your student record is marked withdrawn."
                  : dashboard.paymentBlockedReason === "EXTENSION_SESSION_MISMATCH"
                    ? `Your extension applies to ${dashboard.extensionSession?.name ?? "a different session"}, which is not the current session.`
                    : "You have graduated and have no extension, so no further payment is expected."}
            </p>
          </div>
        </Card>
      )}

      {canSubmit && (
        <Card>
          <CardHeader>
            <CardTitle>Submit a payment claim</CardTitle>
            <CardDescription>
              {dashboard?.dues ? `${dashboard.dues.title} — ${formatNaira(dashboard.dues.amountKobo)}` : ""}
            </CardDescription>
          </CardHeader>
          <div className="grid sm:grid-cols-2 gap-3">
            <Input label="Date paid" type="date" value={paymentDate} onChange={(e) => setPaymentDate(e.target.value)} />
            <Input label="Bank" placeholder="e.g. GTBank" value={bankName} onChange={(e) => setBankName(e.target.value)} />
            <Input label="Depositor name" value={depositorName} onChange={(e) => setDepositorName(e.target.value)} />
            <Input label="Teller / transfer reference" value={paymentReference} onChange={(e) => setPaymentReference(e.target.value)} />
          </div>
          <div className="mt-3">
            <Input label="Notes (optional)" value={notes} onChange={(e) => setNotes(e.target.value)} />
          </div>
          {submit.isError && <p className="text-sm text-danger-600 mt-3">{getApiErrorMessage(submit.error)}</p>}
          <div className="mt-4">
            <Button
              onClick={() => submit.mutate()}
              isLoading={submit.isPending}
              disabled={!paymentDate || !bankName || !depositorName || !paymentReference}
            >
              <Landmark className="h-4 w-4" /> Submit for screening
            </Button>
          </div>
        </Card>
      )}

      {alreadyPaid && (
        <Card className="bg-success-50 border-success-100">
          <p className="text-sm text-success-800">Your dues for this session are already paid. No further claim is needed.</p>
        </Card>
      )}

      {hasPending && (
        <Card className="bg-warn-50 border-warn-100">
          <p className="text-sm text-warn-800">
            You already have a claim awaiting screening. You'll be able to download your receipt once it is approved.
          </p>
        </Card>
      )}

      <Card className="!p-0 overflow-hidden">
        <CardHeader className="px-5 pt-5">
          <CardTitle>Your claims</CardTitle>
          <CardDescription>Every bank/transfer payment you have declared.</CardDescription>
        </CardHeader>
        {isLoading ? (
          <p className="px-5 py-6 text-sm text-ink-400">Loading…</p>
        ) : !claims || claims.length === 0 ? (
          <EmptyState icon={<Landmark className="h-6 w-6" />} title="No claims yet" description="Claims you submit will appear here." />
        ) : (
          <div className="divide-y divide-ink-50">
            {claims.map((claim) => (
              <div key={claim.id} className="px-5 py-3.5 flex items-start justify-between gap-4">
                <div>
                  <p className="text-sm font-medium text-ink-800">
                    {claim.bankName} · {claim.paymentReference}
                  </p>
                  <p className="text-xs text-ink-400 mt-0.5">
                    {new Date(claim.paymentDate).toLocaleDateString()} · {claim.dues.title} · {formatNaira(claim.amountKobo)}
                  </p>
                  {claim.reviewNotes && <p className="text-xs text-ink-500 mt-1">Reviewer: {claim.reviewNotes}</p>}
                </div>
                <Badge className={STATUS_STYLE[claim.status]}>
                  {claim.status === "PENDING" ? <Clock className="h-3 w-3" /> : claim.status === "APPROVED" ? <CheckCircle2 className="h-3 w-3" /> : <XCircle className="h-3 w-3" />}
                  {claim.status}
                </Badge>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}
