import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, XCircle, Landmark, Clock } from "lucide-react";
import { api, getApiErrorMessage } from "../../lib/api";
import { Card, CardHeader, CardTitle, CardDescription } from "../../components/ui/Card";
import { Button } from "../../components/ui/Button";
import { Input, Select } from "../../components/ui/Input";
import { Badge } from "../../components/ui/Badge";
import { EmptyState } from "../../components/ui/EmptyState";
import { Skeleton } from "../../components/ui/Skeleton";
import { useDebouncedValue } from "../../hooks/useDebouncedValue";
import { useAuth } from "../../contexts/AuthContext";
import { PERMISSIONS } from "../../constants/permissions";
import { formatNaira, OfflineClaimStatus, OfflinePaymentClaim } from "../../types";

const STATUS_STYLE: Record<OfflineClaimStatus, string> = {
  PENDING: "bg-warn-50 text-warn-700 border-warn-100",
  APPROVED: "bg-success-50 text-success-700 border-success-100",
  REJECTED: "bg-danger-50 text-danger-700 border-danger-100",
};

interface ClaimsResponse {
  items: OfflinePaymentClaim[];
  total: number;
  page: number;
  totalPages: number;
}

export default function OfflinePaymentsPage() {
  const qc = useQueryClient();
  const { hasPermission } = useAuth();
  const canReview = hasPermission(PERMISSIONS.OFFLINE_PAYMENTS_REVIEW);
  const [status, setStatus] = useState<"PENDING" | "APPROVED" | "REJECTED" | "">("PENDING");
  const [search, setSearch] = useState("");
  const debouncedSearch = useDebouncedValue(search, 300);
  const [active, setActive] = useState<OfflinePaymentClaim | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ["offline-claims-admin", status, debouncedSearch],
    queryFn: async () =>
      (
        await api.get<ClaimsResponse>("/offline-payments/admin", {
          params: { status: status || undefined, search: debouncedSearch || undefined, page: 1, pageSize: 50 },
        })
      ).data,
  });

  const review = useMutation({
    mutationFn: async (input: { decision: "APPROVE" | "REJECT"; reviewNotes: string; paidAt?: string; confirmPassword: string }) =>
      api.post(`/offline-payments/admin/${active?.id}/review`, {
        decision: input.decision,
        reviewNotes: input.reviewNotes || undefined,
        paidAt: input.paidAt || undefined,
        confirmPassword: input.confirmPassword,
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["offline-claims-admin"] });
      qc.invalidateQueries({ queryKey: ["admin-stats"] });
      setActive(null);
    },
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-semibold text-ink-900">Offline Payments</h1>
        <p className="text-sm text-ink-500 mt-1">
          Offline payment tickets opened by students. Check the evidence they sent on WhatsApp and approve only after the
          credit has been confirmed in the association's account.
        </p>
      </div>

      <div className="flex flex-wrap items-end gap-3">
        <div className="w-44">
          <Select label="Status" value={status} onChange={(e) => setStatus(e.target.value as typeof status)}>
            <option value="PENDING">Pending</option>
            <option value="APPROVED">Approved</option>
            <option value="REJECTED">Rejected</option>
            <option value="">All</option>
          </Select>
        </div>
        <div className="flex-1 min-w-[220px]">
          <Input
            label="Search"
            placeholder="Name, matric no., ticket or dues"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
      </div>

      <Card className="!p-0 overflow-hidden">
        <CardHeader className="px-5 pt-5">
          <CardTitle>Screening queue</CardTitle>
          <CardDescription>{data ? `${data.total} claim${data.total === 1 ? "" : "s"}` : "Loading…"}</CardDescription>
        </CardHeader>

        {isLoading ? (
          <div className="p-5 space-y-2">
            {[...Array(4)].map((_, i) => (
              <Skeleton key={i} className="h-12 w-full" />
            ))}
          </div>
        ) : !data || data.items.length === 0 ? (
          <EmptyState icon={<Landmark className="h-6 w-6" />} title="Nothing here" description="No claims match this filter." />
        ) : (
          <div className="divide-y divide-ink-50">
            {data.items.map((claim) => (
              <div key={claim.id} className="px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-medium text-ink-800">
                    {claim.student?.fullName} <span className="text-ink-400 font-normal">· {claim.student?.matricNumber}</span>
                  </p>
                  <p className="text-xs text-ink-500 mt-0.5">
                    {claim.student?.department.name} · {claim.student?.faculty.name}
                  </p>
                  <p className="text-xs text-ink-500 mt-1">
                    {claim.ticketNumber ?? claim.id.slice(0, 8).toUpperCase()} · {claim.dues.title} · {claim.dues.session.name} ·{" "}
                    opened {new Date(claim.submittedAt).toLocaleDateString()} ·{" "}
                    <span className="font-medium text-ink-700">{formatNaira(claim.amountKobo)}</span>
                  </p>
                  {claim.reviewNotes && <p className="text-xs text-ink-400 mt-1">Review note: {claim.reviewNotes}</p>}
                </div>
                <div className="flex items-center gap-3 shrink-0">
                  <Badge className={STATUS_STYLE[claim.status]}>
                    {claim.status === "PENDING" ? <Clock className="h-3 w-3" /> : claim.status === "APPROVED" ? <CheckCircle2 className="h-3 w-3" /> : <XCircle className="h-3 w-3" />}
                    {claim.status}
                  </Badge>
                  {claim.status === "PENDING" && canReview && (
                    <Button size="sm" variant="secondary" onClick={() => setActive(claim)}>
                      Review
                    </Button>
                  )}
                  {claim.status === "APPROVED" && !claim.transaction?.receipt && (
                    <Badge className="bg-ink-50 text-ink-500 border-ink-100">Awaiting receipt</Badge>
                  )}
                  {claim.transaction?.receipt && (
                    <a href={`/verify/receipt/${encodeURIComponent(claim.transaction.receipt.receiptNumber)}`} target="_blank" rel="noreferrer">
                      <Button size="sm" variant="ghost">
                        Receipt
                      </Button>
                    </a>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>

      {active && (
        <ReviewPanel
          claim={active}
          isPending={review.isPending}
          error={review.isError ? getApiErrorMessage(review.error) : null}
          onClose={() => setActive(null)}
          onSubmit={(input) => review.mutate(input)}
        />
      )}
    </div>
  );
}

function ReviewPanel({
  claim,
  isPending,
  error,
  onClose,
  onSubmit,
}: {
  claim: OfflinePaymentClaim;
  isPending: boolean;
  error: string | null;
  onClose: () => void;
  onSubmit: (input: { decision: "APPROVE" | "REJECT"; reviewNotes: string; paidAt?: string; confirmPassword: string }) => void;
}) {
  const [reviewNotes, setReviewNotes] = useState("");
  const [paidAt, setPaidAt] = useState((claim.paymentDate ?? claim.submittedAt).slice(0, 10));
  const [confirmPassword, setConfirmPassword] = useState("");

  return (
    <Card className="border-accent-100">
      <CardHeader className="flex flex-row items-center justify-between !mb-4">
        <div>
          <CardTitle>Review {claim.student?.fullName}'s claim</CardTitle>
          <CardDescription>
            {claim.ticketNumber ?? claim.id.slice(0, 8).toUpperCase()} · {claim.dues.title} · {claim.dues.session.name} ·{" "}
            {formatNaira(claim.amountKobo)}
          </CardDescription>
        </div>
        <button onClick={onClose} className="text-ink-400 hover:text-ink-700">
          <XCircle className="h-5 w-5" />
        </button>
      </CardHeader>

      <div className="grid sm:grid-cols-2 gap-3">
        <Input label="Date credit landed" type="date" value={paidAt} onChange={(e) => setPaidAt(e.target.value)} />
        <Input label="Screening note (optional)" value={reviewNotes} onChange={(e) => setReviewNotes(e.target.value)} />
      </div>
      <div className="mt-3">
        <Input
          label="Confirm your password"
          type="password"
          value={confirmPassword}
          onChange={(e) => setConfirmPassword(e.target.value)}
        />
      </div>

      {error && <p className="text-sm text-danger-600 mt-3">{error}</p>}

      <div className="flex gap-3 mt-4">
        <Button
          onClick={() => onSubmit({ decision: "APPROVE", reviewNotes, paidAt, confirmPassword })}
          isLoading={isPending}
          disabled={!confirmPassword}
        >
          <CheckCircle2 className="h-4 w-4" /> Approve payment
        </Button>
        <Button
          variant="secondary"
          onClick={() => onSubmit({ decision: "REJECT", reviewNotes, confirmPassword })}
          isLoading={isPending}
          disabled={!confirmPassword}
        >
          <XCircle className="h-4 w-4" /> Reject
        </Button>
      </div>
    </Card>
  );
}
