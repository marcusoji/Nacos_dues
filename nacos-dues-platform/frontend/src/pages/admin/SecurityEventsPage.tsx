import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { ShieldAlert, ShieldCheck } from "lucide-react";
import { api } from "../../lib/api";
import { Card } from "../../components/ui/Card";
import { Button } from "../../components/ui/Button";
import { Select } from "../../components/ui/Input";
import { Badge } from "../../components/ui/Badge";
import { EmptyState } from "../../components/ui/EmptyState";
import { Skeleton } from "../../components/ui/Skeleton";

interface SecurityEventRow {
  id: string;
  eventType: string;
  severity: "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";
  ipAddress: string | null;
  resolved: boolean;
  createdAt: string;
  details: Record<string, unknown> | null;
}
interface SecurityEventsResponse {
  items: SecurityEventRow[];
  total: number;
  page: number;
  totalPages: number;
}

const SEVERITY_STYLES: Record<string, string> = {
  LOW: "bg-ink-50 text-ink-500 border-ink-100",
  MEDIUM: "bg-warn-50 text-warn-600 border-warn-100",
  HIGH: "bg-danger-50 text-danger-600 border-danger-100",
  CRITICAL: "bg-danger-100 text-danger-700 border-danger-200",
};

export default function SecurityEventsPage() {
  const [severity, setSeverity] = useState("");
  const [showResolved, setShowResolved] = useState(false);
  const [page, setPage] = useState(1);
  const qc = useQueryClient();

  const { data, isLoading } = useQuery({
    queryKey: ["security-events", severity, showResolved, page],
    queryFn: async () =>
      (
        await api.get<SecurityEventsResponse>("/admin/security-events", {
          // Unchecked (default): filter to resolved=false, i.e. only the
          // active issues someone needs to triage. Checked: send no
          // `resolved` filter at all, i.e. show everything — matching what
          // "Show resolved" actually implies (include them too), not
          // "show ONLY resolved and hide everything active", which is what
          // sending resolved:true here would do.
          params: { severity: severity || undefined, resolved: showResolved ? undefined : "false", page, pageSize: 25 },
        })
      ).data,
  });

  const resolve = useMutation({
    mutationFn: async (id: string) => api.post(`/admin/security-events/${id}/resolve`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["security-events"] }),
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-semibold text-ink-900">Security Events</h1>
        <p className="text-sm text-ink-500 mt-1">Automated flags: failed logins, invalid webhook signatures, amount mismatches, and more.</p>
      </div>

      <div className="flex gap-3">
        <Select value={severity} onChange={(e) => { setSeverity(e.target.value); setPage(1); }} className="w-44">
          <option value="">All severities</option>
          <option value="LOW">Low</option>
          <option value="MEDIUM">Medium</option>
          <option value="HIGH">High</option>
          <option value="CRITICAL">Critical</option>
        </Select>
        <label className="flex items-center gap-2 text-sm text-ink-600">
          <input type="checkbox" checked={showResolved} onChange={(e) => { setShowResolved(e.target.checked); setPage(1); }} className="rounded border-ink-300" />
          Show resolved
        </label>
      </div>

      <Card className="!p-0 overflow-hidden">
        {isLoading ? (
          <div className="p-6 space-y-3">
            {[...Array(5)].map((_, i) => (
              <Skeleton key={i} className="h-12 w-full" />
            ))}
          </div>
        ) : !data || data.items.length === 0 ? (
          <EmptyState icon={<ShieldCheck className="h-8 w-8" />} title="No security events" description="Nothing flagged. That's a good sign." />
        ) : (
          <div className="divide-y divide-ink-50">
            {data.items.map((event) => (
              <div key={event.id} className="px-5 py-4 flex items-start gap-3">
                <ShieldAlert className={`h-4 w-4 shrink-0 mt-0.5 ${event.severity === "CRITICAL" || event.severity === "HIGH" ? "text-danger-500" : "text-warn-500"}`} />
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-mono text-xs text-ink-800">{event.eventType}</span>
                    <Badge className={SEVERITY_STYLES[event.severity]}>{event.severity}</Badge>
                    {event.resolved && <Badge className="bg-success-50 text-success-700 border-success-100">Resolved</Badge>}
                  </div>
                  {event.details && <pre className="text-[11px] text-ink-400 mt-1.5 overflow-x-auto">{JSON.stringify(event.details)}</pre>}
                  <p className="text-[11px] text-ink-400 mt-1">
                    {event.ipAddress ?? "unknown IP"} · {new Date(event.createdAt).toLocaleString("en-NG")}
                  </p>
                </div>
                {!event.resolved && (
                  <Button size="sm" variant="ghost" onClick={() => resolve.mutate(event.id)} isLoading={resolve.isPending}>
                    Mark Resolved
                  </Button>
                )}
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}
