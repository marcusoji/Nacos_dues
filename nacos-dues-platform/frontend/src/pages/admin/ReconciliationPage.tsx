import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { GitCompareArrows, AlertTriangle, CheckCircle2 } from "lucide-react";
import { api, getApiErrorMessage } from "../../lib/api";
import { Card, CardHeader, CardTitle, CardDescription } from "../../components/ui/Card";
import { Button } from "../../components/ui/Button";
import { Input } from "../../components/ui/Input";
import { Badge } from "../../components/ui/Badge";

interface Mismatch {
  type: string;
  reference: string;
  details: Record<string, unknown>;
}
interface ReconciliationRun {
  id: string;
  status: string;
  localCount: number;
  paystackCount: number;
  mismatchCount: number;
  mismatches: Mismatch[];
  completedAt: string;
}

function todayIso() {
  return new Date().toISOString().slice(0, 10);
}
function daysAgoIso(days: number) {
  return new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

const MISMATCH_LABELS: Record<string, string> = {
  MISSING_LOCALLY: "In Paystack, missing locally",
  STATUS_MISMATCH: "Status out of sync (auto-fixed)",
  AMOUNT_MISMATCH: "Amount mismatch",
  UNKNOWN_LOCAL_PENDING: "Stuck pending locally",
};

export default function ReconciliationPage() {
  const [from, setFrom] = useState(daysAgoIso(7));
  const [to, setTo] = useState(todayIso());

  const run = useMutation({
    mutationFn: async () =>
      (await api.post<{ run: ReconciliationRun }>("/admin/reconciliation/run", { from: new Date(from).toISOString(), to: new Date(to).toISOString() })).data.run,
  });

  return (
    <div className="space-y-6 max-w-3xl">
      <div>
        <h1 className="font-display text-2xl font-semibold text-ink-900">Reconciliation</h1>
        <p className="text-sm text-ink-500 mt-1">Compare NACOS's records against Paystack's directly for a date range.</p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Run Reconciliation</CardTitle>
          <CardDescription>Status mismatches (local behind Paystack) are automatically fixed as part of the run.</CardDescription>
        </CardHeader>
        <div className="flex flex-wrap items-end gap-3">
          <Input label="From" type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
          <Input label="To" type="date" value={to} onChange={(e) => setTo(e.target.value)} />
          <Button onClick={() => run.mutate()} isLoading={run.isPending}>
            <GitCompareArrows className="h-4 w-4" /> Run Reconciliation
          </Button>
        </div>
        {run.isError && <p className="text-sm text-danger-600 mt-3">{getApiErrorMessage(run.error)}</p>}
      </Card>

      {run.data && (
        <Card>
          <CardHeader>
            <CardTitle>Results</CardTitle>
            <CardDescription>Completed {new Date(run.data.completedAt).toLocaleString("en-NG")}</CardDescription>
          </CardHeader>

          <div className="grid grid-cols-3 gap-3 mb-5">
            <div className="rounded-lg bg-ink-50 px-4 py-3 text-center">
              <p className="text-xs text-ink-400">Local (successful)</p>
              <p className="font-display text-xl font-semibold text-ink-900">{run.data.localCount}</p>
            </div>
            <div className="rounded-lg bg-ink-50 px-4 py-3 text-center">
              <p className="text-xs text-ink-400">Paystack</p>
              <p className="font-display text-xl font-semibold text-ink-900">{run.data.paystackCount}</p>
            </div>
            <div className={`rounded-lg px-4 py-3 text-center ${run.data.mismatchCount > 0 ? "bg-warn-50" : "bg-success-50"}`}>
              <p className={`text-xs ${run.data.mismatchCount > 0 ? "text-warn-600" : "text-success-600"}`}>Mismatches</p>
              <p className={`font-display text-xl font-semibold ${run.data.mismatchCount > 0 ? "text-warn-700" : "text-success-700"}`}>{run.data.mismatchCount}</p>
            </div>
          </div>

          {run.data.mismatchCount === 0 ? (
            <div className="flex items-center gap-2 text-success-700 bg-success-50 border border-success-100 rounded-lg px-4 py-3 text-sm">
              <CheckCircle2 className="h-4 w-4" /> Everything matches. No action needed.
            </div>
          ) : (
            <div className="divide-y divide-ink-50 border border-ink-100 rounded-lg overflow-hidden">
              {run.data.mismatches.map((m, i) => (
                <div key={i} className="px-4 py-3 flex items-start gap-3">
                  <AlertTriangle className="h-4 w-4 text-warn-500 shrink-0 mt-0.5" />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <Badge className="bg-warn-50 text-warn-700 border-warn-100">{MISMATCH_LABELS[m.type] ?? m.type}</Badge>
                      <span className="font-mono text-xs text-ink-500 truncate">{m.reference}</span>
                    </div>
                    <pre className="text-[11px] text-ink-400 mt-1.5 overflow-x-auto">{JSON.stringify(m.details, null, 0)}</pre>
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>
      )}
    </div>
  );
}
