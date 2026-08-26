import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { Search, Receipt as ReceiptIcon, Download } from "lucide-react";
import { api } from "../../lib/api";
import { Transaction, TransactionStatus, formatNaira } from "../../types";
import { Card } from "../../components/ui/Card";
import { Input, Select } from "../../components/ui/Input";
import { Button } from "../../components/ui/Button";
import { StatusBadge } from "../../components/ui/Badge";
import { EmptyState } from "../../components/ui/EmptyState";
import { Skeleton } from "../../components/ui/Skeleton";
import { useDebouncedValue } from "../../hooks/useDebouncedValue";
import { useAuth } from "../../contexts/AuthContext";
import { PERMISSIONS } from "../../constants/permissions";

const STATUSES: TransactionStatus[] = ["INITIATED", "PENDING", "PROCESSING", "SUCCESS", "FAILED", "ABANDONED", "REVERSED", "REFUNDED", "CANCELLED"];

interface TxnRow extends Transaction {
  student: { fullName: string; matricNumber: string; department: { name: string } };
}
interface TxnResponse {
  items: TxnRow[];
  total: number;
  page: number;
  totalPages: number;
}

export default function TransactionsPage() {
  const { hasPermission } = useAuth();
  const [search, setSearch] = useState("");
  const debouncedSearch = useDebouncedValue(search);
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);

  const { data, isLoading } = useQuery({
    queryKey: ["admin-transactions", debouncedSearch, status, page],
    queryFn: async () =>
      (
        await api.get<TxnResponse>("/payments/admin/transactions", {
          params: { search: debouncedSearch || undefined, status: status || undefined, page, pageSize: 20 },
        })
      ).data,
  });

  const exportUrl = (format: "csv" | "xlsx") => `${import.meta.env.VITE_API_URL ?? ""}/api/reports/export/${format}`;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="font-display text-2xl font-semibold text-ink-900">Transactions</h1>
          <p className="text-sm text-ink-500 mt-1">{data ? `${data.total.toLocaleString()} transactions` : "Loading…"}</p>
        </div>
        {hasPermission(PERMISSIONS.REPORTS_EXPORT) && (
          <div className="flex gap-2">
            <a href={exportUrl("csv")} target="_blank" rel="noreferrer">
              <Button variant="secondary" size="sm">
                <Download className="h-3.5 w-3.5" /> CSV
              </Button>
            </a>
            <a href={exportUrl("xlsx")} target="_blank" rel="noreferrer">
              <Button variant="secondary" size="sm">
                <Download className="h-3.5 w-3.5" /> Excel
              </Button>
            </a>
          </div>
        )}
      </div>

      <div className="flex flex-wrap gap-3">
        <div className="relative flex-1 min-w-[220px] max-w-sm">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-ink-300" />
          <Input placeholder="Search name, matric no., or reference…" className="pl-10" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} />
        </div>
        <Select value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }} className="w-48">
          <option value="">All statuses</option>
          {STATUSES.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </Select>
      </div>

      <Card className="!p-0 overflow-hidden">
        {isLoading ? (
          <div className="p-6 space-y-3">
            {[...Array(6)].map((_, i) => (
              <Skeleton key={i} className="h-12 w-full" />
            ))}
          </div>
        ) : !data || data.items.length === 0 ? (
          <EmptyState icon={<ReceiptIcon className="h-8 w-8" />} title="No transactions found" description="Try adjusting your search or filters." />
        ) : (
          <>
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-ink-100 text-left text-ink-400 text-xs uppercase tracking-wide">
                  <th className="px-5 py-3 font-medium">Student</th>
                  <th className="px-5 py-3 font-medium">Amount</th>
                  <th className="px-5 py-3 font-medium">Status</th>
                  <th className="px-5 py-3 font-medium">Channel</th>
                  <th className="px-5 py-3 font-medium">Date</th>
                  <th className="px-5 py-3 font-medium">Reference</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-ink-50">
                {data.items.map((t) => (
                  <tr key={t.id} className="hover:bg-ink-50/50 transition-colors cursor-pointer">
                    <td className="px-5 py-3.5">
                      <Link to={`/admin/transactions/${t.id}`} className="block">
                        <p className="text-ink-800 font-medium">{t.student.fullName}</p>
                        <p className="text-xs font-mono text-ink-400">{t.student.matricNumber}</p>
                      </Link>
                    </td>
                    <td className="px-5 py-3.5 font-mono text-ink-800">{formatNaira(t.amountKobo)}</td>
                    <td className="px-5 py-3.5">
                      <StatusBadge status={t.status} />
                    </td>
                    <td className="px-5 py-3.5 text-ink-500">{t.channel ?? "—"}</td>
                    <td className="px-5 py-3.5 text-ink-500 whitespace-nowrap">{new Date(t.createdAt).toLocaleDateString("en-NG", { month: "short", day: "numeric" })}</td>
                    <td className="px-5 py-3.5 font-mono text-xs text-ink-400">{t.reference}</td>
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
