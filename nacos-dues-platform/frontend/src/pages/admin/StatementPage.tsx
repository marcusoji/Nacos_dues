import { useQuery } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { Landmark, TrendingUp, Wallet, AlertCircle } from "lucide-react";
import { api } from "../../lib/api";
import { formatNaira } from "../../types";
import { Card, CardHeader, CardTitle, CardDescription } from "../../components/ui/Card";
import { Badge } from "../../components/ui/Badge";
import { SkeletonCard } from "../../components/ui/Skeleton";
import { useSessionSelector } from "../../hooks/useSessionSelector";

interface DepartmentLine {
  departmentId: string;
  department: string;
  faculty: string;
  students: number;
  expectedKobo: string;
  collectedKobo: string;
  outstandingKobo: string;
}

interface Statement {
  session: { id: string; name: string };
  scope: "ALL" | "FACULTY" | "DEPARTMENT";
  totalStudents: number;
  totalExpectedKobo: string;
  totalCollectedKobo: string;
  outstandingKobo: string;
  onlineCollectedKobo: string;
  offlineCollectedKobo: string;
  departments: DepartmentLine[];
}

export default function StatementPage() {
  const { sessionId, SessionSelector } = useSessionSelector();

  const { data, isLoading } = useQuery({
    queryKey: ["statement", sessionId],
    queryFn: async () => (await api.get<Statement>("/admin/statement", { params: { sessionId } })).data,
    enabled: Boolean(sessionId),
  });

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="font-display text-2xl font-semibold text-ink-900">Statement of Account</h1>
          <p className="text-sm text-ink-500 mt-1">
            Expected against collected, for the body you are scoped to. All payments settle into the same Paystack account;
            this view only narrows what you can see.
          </p>
        </div>
        <SessionSelector />
      </div>

      {isLoading || !data ? (
        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[...Array(4)].map((_, i) => (
            <SkeletonCard key={i} />
          ))}
        </div>
      ) : (
        <>
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <Stat icon={<Wallet className="h-5 w-5" />} label="Expected" value={formatNaira(data.totalExpectedKobo)} />
            <Stat icon={<TrendingUp className="h-5 w-5" />} label="Collected" value={formatNaira(data.totalCollectedKobo)} tone="success" />
            <Stat icon={<AlertCircle className="h-5 w-5" />} label="Outstanding" value={formatNaira(data.outstandingKobo)} tone="warn" />
            <Stat icon={<Landmark className="h-5 w-5" />} label="Students" value={data.totalStudents.toLocaleString()} />
          </div>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between !mb-4">
              <div>
                <CardTitle>Collection channels</CardTitle>
                <CardDescription>How the money reached the account.</CardDescription>
              </div>
              <Badge>{data.scope === "ALL" ? "All faculties" : data.scope === "FACULTY" ? "Faculty scope" : "Department scope"}</Badge>
            </CardHeader>
            <div className="grid sm:grid-cols-2 gap-4">
              <div className="rounded-lg border border-ink-100 px-4 py-3">
                <p className="text-xs text-ink-400">Paystack (online)</p>
                <p className="font-mono font-medium text-ink-800 mt-1">{formatNaira(data.onlineCollectedKobo)}</p>
              </div>
              <div className="rounded-lg border border-ink-100 px-4 py-3">
                <p className="text-xs text-ink-400">Bank / transfer (offline)</p>
                <p className="font-mono font-medium text-ink-800 mt-1">{formatNaira(data.offlineCollectedKobo)}</p>
              </div>
            </div>
          </Card>

          <Card className="!p-0 overflow-hidden">
            <CardHeader className="px-5 pt-5">
              <CardTitle>By department</CardTitle>
              <CardDescription>Only departments inside your scope are listed.</CardDescription>
            </CardHeader>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-ink-100 text-left text-ink-400 text-xs uppercase tracking-wide">
                    <th className="px-5 py-2.5 font-medium">Department</th>
                    <th className="px-5 py-2.5 font-medium">Faculty</th>
                    <th className="px-5 py-2.5 font-medium text-right">Students</th>
                    <th className="px-5 py-2.5 font-medium text-right">Expected</th>
                    <th className="px-5 py-2.5 font-medium text-right">Collected</th>
                    <th className="px-5 py-2.5 font-medium text-right">Outstanding</th>
                  </tr>
                </thead>
                <tbody>
                  {data.departments.map((d) => (
                    <tr key={d.departmentId} className="border-b border-ink-50 last:border-0">
                      <td className="px-5 py-3 font-medium text-ink-800">{d.department}</td>
                      <td className="px-5 py-3 text-ink-500">{d.faculty}</td>
                      <td className="px-5 py-3 text-right text-ink-600">{d.students}</td>
                      <td className="px-5 py-3 text-right font-mono text-ink-700">{formatNaira(d.expectedKobo)}</td>
                      <td className="px-5 py-3 text-right font-mono text-success-700">{formatNaira(d.collectedKobo)}</td>
                      <td className="px-5 py-3 text-right font-mono text-warn-700">{formatNaira(d.outstandingKobo)}</td>
                    </tr>
                  ))}
                  {data.departments.length === 0 && (
                    <tr>
                      <td colSpan={6} className="px-5 py-8 text-center text-ink-400">
                        No departments in scope for this session.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </Card>
        </>
      )}
    </div>
  );
}

function Stat({ icon, label, value, tone }: { icon: ReactNode; label: string; value: string; tone?: "success" | "warn" }) {
  const toneClass = tone === "success" ? "text-success-700" : tone === "warn" ? "text-warn-700" : "text-ink-900";
  return (
    <Card>
      <div className="flex items-center gap-2 text-ink-400 text-xs font-medium uppercase tracking-wide">
        {icon}
        {label}
      </div>
      <p className={`font-display text-xl font-semibold mt-2 ${toneClass}`}>{value}</p>
    </Card>
  );
}
