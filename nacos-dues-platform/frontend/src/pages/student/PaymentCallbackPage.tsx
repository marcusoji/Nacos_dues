import { useEffect, useRef, useState } from "react";
import { useSearchParams, Link, useNavigate } from "react-router-dom";
import { CheckCircle2, Clock, XCircle, Loader2, ShieldCheck, RotateCcw } from "lucide-react";
import { api } from "../../lib/api";
import { Transaction, formatNaira } from "../../types";
import { Button } from "../../components/ui/Button";
import { Card } from "../../components/ui/Card";

const POLL_INTERVAL_MS = 3500;
const MAX_POLL_ATTEMPTS = 12; // ~42s of active polling before settling into a "still confirming" resting state

type ViewState = "verifying" | "success" | "pending" | "failed" | "error";

/**
 * This page is the concrete implementation of Section 20/21 of the brief:
 * after Paystack redirects back, we NEVER show "Payment Successful"
 * immediately. We show "Verifying..." and only trust what
 * GET /payments/verify/:reference — the backend re-checking Paystack
 * directly — tells us.
 */
export default function PaymentCallbackPage() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const reference = searchParams.get("reference") ?? searchParams.get("trxref");

  const [viewState, setViewState] = useState<ViewState>("verifying");
  const [transaction, setTransaction] = useState<Transaction | null>(null);
  const attemptsRef = useRef(0);
  const timeoutRef = useRef<ReturnType<typeof setTimeout>>();

  useEffect(() => {
    if (!reference) {
      setViewState("error");
      return;
    }

    let cancelled = false;

    async function poll() {
      try {
        const { data } = await api.get<{ transaction: Transaction }>(`/payments/verify/${encodeURIComponent(reference!)}`);
        if (cancelled) return;
        setTransaction(data.transaction);

        if (data.transaction.status === "SUCCESS") {
          setViewState("success");
          return;
        }
        if (["FAILED", "ABANDONED", "CANCELLED"].includes(data.transaction.status)) {
          setViewState("failed");
          return;
        }

        // PENDING / PROCESSING / INITIATED — keep polling for a while, then
        // settle into a calm "still confirming" resting state rather than
        // spinning forever (bank transfers can take minutes, not seconds).
        attemptsRef.current += 1;
        if (attemptsRef.current >= MAX_POLL_ATTEMPTS) {
          setViewState("pending");
          return;
        }
        timeoutRef.current = setTimeout(poll, POLL_INTERVAL_MS);
      } catch {
        if (!cancelled) setViewState("error");
      }
    }

    poll();
    return () => {
      cancelled = true;
      if (timeoutRef.current) clearTimeout(timeoutRef.current);
    };
  }, [reference]);

  const checkAgain = () => {
    setViewState("verifying");
    attemptsRef.current = 0;
    setTimeout(() => window.location.reload(), 50);
  };

  return (
    <div className="min-h-[70vh] flex items-center justify-center">
      <div className="w-full max-w-md">
        {viewState === "verifying" && (
          <Card className="text-center py-12">
            <Loader2 className="h-8 w-8 text-accent-500 animate-spin mx-auto mb-4" />
            <h1 className="font-display text-lg font-semibold text-ink-900">Verifying your payment…</h1>
            <p className="text-sm text-ink-500 mt-2">Please don't close this page. This usually takes a few seconds.</p>
          </Card>
        )}

        {viewState === "success" && transaction && (
          <Card className="text-center py-10 border-success-100 animate-fade-up">
            <div className="h-14 w-14 rounded-full bg-success-500 text-white flex items-center justify-center mx-auto mb-4 animate-check-pop">
              <CheckCircle2 className="h-7 w-7" />
            </div>
            <h1 className="font-display text-xl font-semibold text-ink-900">Payment Successful</h1>
            <p className="text-sm text-ink-500 mt-1.5">{formatNaira(transaction.amountKobo)} received and confirmed.</p>
            <div className="flex flex-col sm:flex-row gap-2.5 justify-center mt-7">
              {transaction.receipt && (
                <Link to={`/receipts/${transaction.receipt.id}`}>
                  <Button variant="gold">
                    <ShieldCheck className="h-4 w-4" /> View Receipt
                  </Button>
                </Link>
              )}
              <Button variant="secondary" onClick={() => navigate("/dashboard")}>
                Back to Dashboard
              </Button>
            </div>
          </Card>
        )}

        {viewState === "pending" && (
          <Card className="text-center py-10 border-warn-100 animate-fade-up">
            <div className="h-14 w-14 rounded-full bg-warn-500 text-white flex items-center justify-center mx-auto mb-4">
              <Clock className="h-7 w-7" />
            </div>
            <h1 className="font-display text-xl font-semibold text-ink-900">Your payment is still being confirmed</h1>
            <p className="text-sm text-ink-500 mt-1.5 max-w-xs mx-auto">
              This is common with bank transfers. We'll update your dashboard the moment it's confirmed — please don't pay again.
            </p>
            <div className="flex flex-col sm:flex-row gap-2.5 justify-center mt-7">
              <Button onClick={checkAgain}>
                <RotateCcw className="h-4 w-4" /> Check Payment Status
              </Button>
              <Button variant="secondary" onClick={() => navigate("/dashboard")}>
                Back to Dashboard
              </Button>
            </div>
          </Card>
        )}

        {viewState === "failed" && transaction && (
          <Card className="text-center py-10 border-danger-100 animate-fade-up">
            <div className="h-14 w-14 rounded-full bg-danger-500 text-white flex items-center justify-center mx-auto mb-4">
              <XCircle className="h-7 w-7" />
            </div>
            <h1 className="font-display text-xl font-semibold text-ink-900">
              {transaction.status === "ABANDONED" ? "Payment Not Completed" : "Payment Failed"}
            </h1>
            <p className="text-sm text-ink-500 mt-1.5 max-w-xs mx-auto">
              {transaction.status === "ABANDONED"
                ? "It looks like the payment window was closed before completing. No charge was made."
                : "Your payment could not be processed. You have not been charged."}
            </p>
            <div className="flex flex-col sm:flex-row gap-2.5 justify-center mt-7">
              <Button onClick={() => navigate("/dashboard")}>Try Again</Button>
              <Button variant="secondary" onClick={() => navigate("/dashboard")}>
                Back to Dashboard
              </Button>
            </div>
          </Card>
        )}

        {viewState === "error" && (
          <Card className="text-center py-10 animate-fade-up">
            <div className="h-14 w-14 rounded-full bg-ink-100 text-ink-500 flex items-center justify-center mx-auto mb-4">
              <XCircle className="h-7 w-7" />
            </div>
            <h1 className="font-display text-xl font-semibold text-ink-900">We hit a snag checking your payment</h1>
            <p className="text-sm text-ink-500 mt-1.5">
              Your payment may still have gone through. Please check your dashboard, or contact NACOS if you're unsure — do not pay again without checking first.
            </p>
            <div className="flex justify-center mt-7">
              <Button onClick={() => navigate("/dashboard")}>Go to Dashboard</Button>
            </div>
          </Card>
        )}
      </div>
    </div>
  );
}
