import { useQuery } from "@tanstack/react-query";
import { Download, FileSpreadsheet } from "lucide-react";
import { api } from "../../lib/api";
import { Card, CardHeader, CardTitle, CardDescription } from "../../components/ui/Card";
import { Button } from "../../components/ui/Button";
import { Badge } from "../../components/ui/Badge";
import { Skeleton } from "../../components/ui/Skeleton";
import { useSessionSelector } from "../../hooks/useSessionSelector";

interface PaidUnpaidRow {
  matricNumber: string;
  fullName: string;
  department: string;
  faculty: string;
  level: string;
  status: "PAID" | "UNPAID";
}

export default function ReportsPage() {
  const { sessionId, SessionSelector } = useSessionSelector();

  const { data: paidUnpaid, isLoading } = useQuery({
    queryKey: ["report-paid-unpaid", sessionId],
    queryFn: async () => (await api.get<{ data: PaidUnpaidRow[] }>("/reports/paid-unpaid", { params: { sessionId } })).data.data,
    enabled: Boolean(sessionId),
  });

  const paidCount = paidUnpaid?.filter((r) => r.status === "PAID").length ?? 0;
  const unpaidCount = (paidUnpaid?.length ?? 0) - paidCount;

  const exportUrl = (format: "csv" | "xlsx") => `${import.meta.env.VITE_API_URL ?? ""}/api/reports/export/${format}${sessionId ? `?sessionId=${sessionId}` : ""}`;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="font-display text-2xl font-semibold text-ink-900">Reports</h1>
          <p className="text-sm text-ink-500 mt-1">Paid/unpaid status and exportable transaction records.</p>
        </div>
        <SessionSelector />
      </div>

      <div className="flex gap-3">
        <a href={exportUrl("csv")} target="_blank" rel="noreferrer">
          <Button variant="secondary">
            <Download className="h-4 w-4" /> Export Transactions (CSV)
          </Button>
        </a>
        <a href={exportUrl("xlsx")} target="_blank" rel="noreferrer">
          <Button variant="secondary">
            <FileSpreadsheet className="h-4 w-4" /> Export Transactions (Excel)
          </Button>
        </a>
      </div>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between !mb-4">
          <div>
            <CardTitle>Paid / Unpaid Students</CardTitle>
            <CardDescription>Active students for the selected session.</CardDescription>
          </div>
          <div className="flex gap-2">
            <Badge className="bg-success-50 text-success-700 border-success-100">{paidCount} paid</Badge>
            <Badge className="bg-warn-50 text-warn-700 border-warn-100">{unpaidCount} unpaid</Badge>
          </div>
        </CardHeader>

        {isLoading ? (
          <div className="space-y-2">
            {[...Array(5)].map((_, i) => (
              <Skeleton key={i} className="h-10 w-full" />
            ))}
          </div>
        ) : (
          <div className="max-h-[480px] overflow-y-auto">
            <table className="w-full text-sm">
              <thead className="sticky top-0 bg-white">
                <tr className="border-b border-ink-100 text-left text-ink-400 text-xs uppercase tracking-wide">
                  <th className="py-2.5 font-medium">Name</th>
                  <th className="py-2.5 font-medium">Matric No.</th>
                  <th className="py-2.5 font-medium">Department</th>
                  <th className="py-2.5 font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-ink-50">
                {paidUnpaid?.map((r) => (
                  <tr key={r.matricNumber}>
                    <td className="py-2.5 text-ink-800">{r.fullName}</td>
                    <td className="py-2.5 font-mono text-ink-500">{r.matricNumber}</td>
                    <td className="py-2.5 text-ink-500">{r.department}</td>
                    <td className="py-2.5">
                      <Badge className={r.status === "PAID" ? "bg-success-50 text-success-700 border-success-100" : "bg-warn-50 text-warn-700 border-warn-100"}>
                        {r.status}
                      </Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
