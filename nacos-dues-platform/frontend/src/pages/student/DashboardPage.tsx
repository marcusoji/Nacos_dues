import { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { CheckCircle2, Clock, ArrowRight, AlertCircle, ShieldCheck, CreditCard, Landmark, Smartphone, GraduationCap } from "lucide-react";
import { api, getApiErrorMessage } from "../../lib/api";
import { DashboardSummary, formatNaira } from "../../types";
import { Card, CardHeader, CardTitle, CardDescription } from "../../components/ui/Card";
import { Button } from "../../components/ui/Button";
import { StatusBadge } from "../../components/ui/Badge";
import { LedgerRow } from "../../components/ui/LedgerRow";
import { SkeletonCard } from "../../components/ui/Skeleton";

export default function DashboardPage() {
  const [payError, setPayError] = useState<string | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ["dashboard"],
    queryFn: async () => (await api.get<DashboardSummary>("/students/me/dashboard")).data,
  });

  const initializePayment = useMutation({
    mutationFn: async () => (await api.post<{ transaction: { authorizationUrl: string } }>("/payments/initialize")).data,
    onSuccess: (result) => {
      window.location.href = result.transaction.authorizationUrl;
    },
    onError: (err) => setPayError(getApiErrorMessage(err, "We couldn't start your payment. Please try again.")),
  });

  if (isLoading) {
    return (
      <div className="space-y-6">
        <SkeletonCard />
        <SkeletonCard />
      </div>
    );
  }

  if (!data) return null;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-semibold text-ink-900">Hi, {data.student.fullName.split(" ")[0]} 👋</h1>
        <p className="text-sm text-ink-500 mt-1">
          {data.student.department.name} · {data.student.level} Level · {data.currentSession?.name ?? "No active session"}
        </p>
      </div>

      {data.isGraduate && (
        <Card className={data.hasExtension ? "bg-accent-50 border-accent-100" : "bg-success-50 border-success-100"}>
          <div className="flex items-start gap-3">
            <GraduationCap className={`h-5 w-5 shrink-0 mt-0.5 ${data.hasExtension ? "text-accent-600" : "text-success-600"}`} />
            <div>
              <p className="text-sm font-medium text-ink-800">
                {data.hasExtension ? "Graduate — extension approved" : "Congratulations, you've graduated"}
              </p>
              <p className="text-xs text-ink-500 mt-1">
                {data.hasExtension
                  ? `Your 400 level dues are complete. You may still pay dues for ${data.extensionSession?.name ?? "your extension session"}.`
                  : "Your 400 level dues are complete. No further payment is expected."}
              </p>
            </div>
          </div>
        </Card>
      )}

      {data.canPay === false && data.paymentBlockedReason && (
        <Card className="bg-danger-50 border-danger-100">
          <div className="flex items-start gap-3">
            <AlertCircle className="h-5 w-5 text-danger-600 shrink-0 mt-0.5" />
            <p className="text-sm text-danger-800">
              {data.paymentBlockedReason === "SUSPENDED"
                ? "Your student record is suspended. Contact the NACOS secretariat before making a payment."
                : data.paymentBlockedReason === "WITHDRAWN"
                  ? "Your student record is marked withdrawn."
                  : data.paymentBlockedReason === "EXTENSION_SESSION_MISMATCH"
                    ? `Your extension applies to ${data.extensionSession?.name ?? "a different session"}, which is not the current session.`
                    : "You have graduated and have no extension, so no further payment is expected."}
            </p>
          </div>
        </Card>
      )}

      {!data.currentSession && (
        <Card className="bg-warn-50 border-warn-100">
          <div className="flex items-start gap-3">
            <AlertCircle className="h-5 w-5 text-warn-600 shrink-0 mt-0.5" />
            <p className="text-sm text-warn-800">There's no active academic session configured yet. Check back once NACOS opens dues collection.</p>
          </div>
        </Card>
      )}

      {data.currentSession && !data.dues && (
        <Card className="bg-ink-50 border-ink-100">
          <p className="text-sm text-ink-600">No dues have been configured for you this session yet. Check back soon.</p>
        </Card>
      )}

      {data.dues && (
        <Card className={data.isPaid ? "border-success-100" : "border-accent-100"}>
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-5">
            <div className="flex items-start gap-4">
              <div className={`h-12 w-12 rounded-xl flex items-center justify-center shrink-0 ${data.isPaid ? "bg-success-50 text-success-600" : "bg-accent-50 text-accent-600"}`}>
                {data.isPaid ? <CheckCircle2 className="h-6 w-6" /> : <Clock className="h-6 w-6" />}
              </div>
              <div>
                <p className="text-sm text-ink-500">{data.dues.title}</p>
                <p className="font-display text-2xl font-semibold text-ink-900 mt-0.5">{formatNaira(data.dues.amountKobo)}</p>
                <div className="mt-1.5">{data.latestTransaction && <StatusBadge status={data.latestTransaction.status} />}</div>
              </div>
            </div>

            <div className="shrink-0">
              {data.isPaid && data.receipt ? (
                <Link to={`/receipts/${data.receipt.id}`}>
                  <Button variant="gold">
                    <ShieldCheck className="h-4 w-4" /> View Receipt
                  </Button>
                </Link>
              ) : data.isPaid ? (
                <Button variant="secondary" disabled>
                  Receipt pending
                </Button>
              ) : data.latestTransaction && ["PENDING", "PROCESSING"].includes(data.latestTransaction.status) ? (
                <Link to={`/payment/callback?reference=${data.latestTransaction.reference}`}>
                  <Button variant="secondary">Check Payment Status</Button>
                </Link>
              ) : data.canPay === false ? (
                <Button variant="secondary" disabled>
                  Payment not available
                </Button>
              ) : (
                <Button onClick={() => initializePayment.mutate()} isLoading={initializePayment.isPending}>
                  Pay Dues <ArrowRight className="h-4 w-4" />
                </Button>
              )}
            </div>
          </div>

          {payError && <p className="text-sm text-danger-600 bg-danger-50 border border-danger-100 rounded-lg px-3 py-2 mt-4">{payError}</p>}

          {!data.isPaid && data.canPay !== false && (
            <p className="text-xs text-ink-500 mt-3">
              Already paid at the bank or by transfer?{" "}
              <Link to="/offline-payment" className="text-accent-600 hover:text-accent-700 font-medium">
                Submit it for screening
              </Link>
            </p>
          )}

          {!data.isPaid && data.canPay !== false && (
            <div className="flex items-center gap-4 mt-5 pt-5 border-t border-ink-50 text-xs text-ink-400">
              <span className="flex items-center gap-1.5">
                <CreditCard className="h-3.5 w-3.5" /> Card
              </span>
              <span className="flex items-center gap-1.5">
                <Landmark className="h-3.5 w-3.5" /> Bank Transfer
              </span>
              <span className="flex items-center gap-1.5">
                <Smartphone className="h-3.5 w-3.5" /> USSD
              </span>
              <span className="text-ink-300">via Paystack</span>
            </div>
          )}
        </Card>
      )}

      {data.recentTransactions && data.recentTransactions.length > 0 && (
        <Card>
          <CardHeader className="flex flex-row items-center justify-between !mb-3">
            <div>
              <CardTitle>Recent Activity</CardTitle>
              <CardDescription>Your last few payment attempts for this due.</CardDescription>
            </div>
            <Link to="/history" className="text-sm text-accent-600 hover:text-accent-700 font-medium">
              View all
            </Link>
          </CardHeader>
          <div className="divide-y divide-ink-50">
            {data.recentTransactions.slice(0, 3).map((t) => (
              <LedgerRow key={t.id} label={new Date(t.createdAt).toLocaleDateString("en-NG", { month: "short", day: "numeric" })} value={<StatusBadge status={t.status} />} />
            ))}
          </div>
        </Card>
      )}
    </div>
  );
}
