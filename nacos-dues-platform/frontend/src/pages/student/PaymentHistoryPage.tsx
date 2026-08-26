import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { Receipt as ReceiptIcon } from "lucide-react";
import { api } from "../../lib/api";
import { Transaction, formatNaira } from "../../types";
import { Card } from "../../components/ui/Card";
import { StatusBadge } from "../../components/ui/Badge";
import { Button } from "../../components/ui/Button";
import { EmptyState } from "../../components/ui/EmptyState";
import { Skeleton } from "../../components/ui/Skeleton";

interface HistoryResponse {
  items: Transaction[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

export default function PaymentHistoryPage() {
  const [page, setPage] = useState(1);

  const { data, isLoading } = useQuery({
    queryKey: ["history", page],
    queryFn: async () => (await api.get<HistoryResponse>("/students/me/history", { params: { page, pageSize: 15 } })).data,
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-semibold text-ink-900">Payment History</h1>
        <p className="text-sm text-ink-500 mt-1">Every payment attempt associated with your account.</p>
      </div>

      <Card className="!p-0 overflow-hidden">
        {isLoading ? (
          <div className="p-6 space-y-3">
            {[...Array(4)].map((_, i) => (
              <Skeleton key={i} className="h-12 w-full" />
            ))}
          </div>
        ) : !data || data.items.length === 0 ? (
          <EmptyState icon={<ReceiptIcon className="h-8 w-8" />} title="No payments yet" description="Once you make a payment, it will show up here." />
        ) : (
          <>
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-ink-100 text-left text-ink-400 text-xs uppercase tracking-wide">
                  <th className="px-5 py-3 font-medium">Date</th>
                  <th className="px-5 py-3 font-medium">Dues</th>
                  <th className="px-5 py-3 font-medium">Amount</th>
                  <th className="px-5 py-3 font-medium">Status</th>
                  <th className="px-5 py-3 font-medium">Reference</th>
                  <th className="px-5 py-3 font-medium"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-ink-50">
                {data.items.map((t) => (
                  <tr key={t.id} className="hover:bg-ink-50/50 transition-colors">
                    <td className="px-5 py-3.5 text-ink-600 whitespace-nowrap">
                      {new Date(t.createdAt).toLocaleDateString("en-NG", { year: "numeric", month: "short", day: "numeric" })}
                    </td>
                    <td className="px-5 py-3.5 text-ink-800">{t.dues?.title ?? "—"}</td>
                    <td className="px-5 py-3.5 font-mono text-ink-800">{formatNaira(t.amountKobo)}</td>
                    <td className="px-5 py-3.5">
                      <StatusBadge status={t.status} />
                    </td>
                    <td className="px-5 py-3.5 font-mono text-xs text-ink-400">{t.reference}</td>
                    <td className="px-5 py-3.5 text-right">
                      {t.receipt && (
                        <Link to={`/receipts/${t.receipt.id}`} className="text-accent-600 hover:text-accent-700 font-medium text-xs">
                          View Receipt
                        </Link>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            {data.totalPages > 1 && (
              <div className="flex items-center justify-between px-5 py-3.5 border-t border-ink-100">
                <p className="text-xs text-ink-400">
                  Page {data.page} of {data.totalPages}
                </p>
                <div className="flex gap-2">
                  <Button variant="secondary" size="sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
                    Previous
                  </Button>
                  <Button variant="secondary" size="sm" disabled={page >= data.totalPages} onClick={() => setPage((p) => p + 1)}>
                    Next
                  </Button>
                </div>
              </div>
            )}
          </>
        )}
      </Card>
    </div>
  );
}
