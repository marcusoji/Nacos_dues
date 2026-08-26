import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ScrollText } from "lucide-react";
import { api } from "../../lib/api";
import { Card } from "../../components/ui/Card";
import { Input } from "../../components/ui/Input";
import { Button } from "../../components/ui/Button";
import { EmptyState } from "../../components/ui/EmptyState";
import { Skeleton } from "../../components/ui/Skeleton";
import { useDebouncedValue } from "../../hooks/useDebouncedValue";

interface AuditLogRow {
  id: string;
  action: string;
  entityType: string | null;
  entityId: string | null;
  reason: string | null;
  ipAddress: string | null;
  createdAt: string;
  actor: { email: string } | null;
  actorRole: string | null;
}
interface AuditLogsResponse {
  items: AuditLogRow[];
  total: number;
  page: number;
  totalPages: number;
}

export default function AuditLogsPage() {
  const [actionFilter, setActionFilter] = useState("");
  const debouncedAction = useDebouncedValue(actionFilter);
  const [page, setPage] = useState(1);

  const { data, isLoading } = useQuery({
    queryKey: ["audit-logs", debouncedAction, page],
    queryFn: async () => (await api.get<AuditLogsResponse>("/admin/audit-logs", { params: { action: debouncedAction || undefined, page, pageSize: 30 } })).data,
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-semibold text-ink-900">Audit Logs</h1>
        <p className="text-sm text-ink-500 mt-1">An immutable, append-only record of every sensitive action taken in the system.</p>
      </div>

      <Input
        placeholder="Filter by action (e.g. DUES_AMOUNT_CHANGED)…"
        className="max-w-sm font-mono text-xs"
        value={actionFilter}
        onChange={(e) => {
          setActionFilter(e.target.value.toUpperCase());
          setPage(1);
        }}
      />

      <Card className="!p-0 overflow-hidden">
        {isLoading ? (
          <div className="p-6 space-y-3">
            {[...Array(6)].map((_, i) => (
              <Skeleton key={i} className="h-10 w-full" />
            ))}
          </div>
        ) : !data || data.items.length === 0 ? (
          <EmptyState icon={<ScrollText className="h-8 w-8" />} title="No audit entries found" />
        ) : (
          <>
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-ink-100 text-left text-ink-400 text-xs uppercase tracking-wide">
                  <th className="px-5 py-3 font-medium">Action</th>
                  <th className="px-5 py-3 font-medium">Actor</th>
                  <th className="px-5 py-3 font-medium">Entity</th>
                  <th className="px-5 py-3 font-medium">Reason</th>
                  <th className="px-5 py-3 font-medium">IP</th>
                  <th className="px-5 py-3 font-medium">When</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-ink-50">
                {data.items.map((log) => (
                  <tr key={log.id} className="hover:bg-ink-50/50">
                    <td className="px-5 py-3 font-mono text-xs text-ink-800">{log.action}</td>
                    <td className="px-5 py-3 text-ink-500">{log.actor?.email ?? "system"}</td>
                    <td className="px-5 py-3 text-ink-500 font-mono text-xs">{log.entityType ? `${log.entityType}` : "—"}</td>
                    <td className="px-5 py-3 text-ink-500 max-w-[220px] truncate" title={log.reason ?? ""}>
                      {log.reason ?? "—"}
                    </td>
                    <td className="px-5 py-3 text-ink-400 font-mono text-xs">{log.ipAddress ?? "—"}</td>
                    <td className="px-5 py-3 text-ink-400 whitespace-nowrap text-xs">{new Date(log.createdAt).toLocaleString("en-NG")}</td>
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
