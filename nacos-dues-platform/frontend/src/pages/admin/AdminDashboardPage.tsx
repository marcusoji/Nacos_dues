import { useQuery } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { AreaChart, Area, XAxis, YAxis, Tooltip, ResponsiveContainer, PieChart, Pie, Cell, BarChart, Bar, CartesianGrid } from "recharts";
import { Users, CheckCircle2, Clock, TrendingUp } from "lucide-react";
import { api } from "../../lib/api";
import { formatNaira } from "../../types";
import { Card, CardHeader, CardTitle, CardDescription } from "../../components/ui/Card";
import { SkeletonCard } from "../../components/ui/Skeleton";
import { useSessionSelector } from "../../hooks/useSessionSelector";

interface DashboardStats {
  session: { id: string; name: string } | null;
  totalStudents: number;
  paidStudents: number;
  unpaidStudents: number;
  pendingPayments: number;
  totalCollectedKobo: string;
  totalExpectedKobo: string;
  collectionPercentage: number;
}

const CHART_COLORS = ["#2F6FED", "#CA9A2E", "#1E8E5A", "#C23B3B", "#6B76A3", "#8FB0FF"];

export default function AdminDashboardPage() {
  const { sessionId, SessionSelector } = useSessionSelector();

  const { data: stats, isLoading } = useQuery({
    queryKey: ["admin-stats", sessionId],
    queryFn: async () => (await api.get<DashboardStats>("/admin/stats", { params: { sessionId } })).data,
    enabled: Boolean(sessionId),
  });

  const { data: trend } = useQuery({
    queryKey: ["admin-trend", sessionId],
    queryFn: async () => (await api.get<{ data: { date: string; count: number; totalKobo: string }[] }>("/admin/stats/payments-over-time", { params: { sessionId, days: 30 } })).data.data,
    enabled: Boolean(sessionId),
  });

  const { data: deptBreakdown } = useQuery({
    queryKey: ["admin-dept", sessionId],
    queryFn: async () => (await api.get<{ data: { department: string; studentCount: number; paidCount: number }[] }>("/admin/stats/department-breakdown", { params: { sessionId } })).data.data,
    enabled: Boolean(sessionId),
  });

  const { data: channelBreakdown } = useQuery({
    queryKey: ["admin-channel", sessionId],
    queryFn: async () => (await api.get<{ data: { channel: string; count: number }[] }>("/admin/stats/channel-breakdown", { params: { sessionId } })).data.data,
    enabled: Boolean(sessionId),
  });

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="font-display text-2xl font-semibold text-ink-900">Overview</h1>
          <p className="text-sm text-ink-500 mt-1">Collection performance for the selected session.</p>
        </div>
        <SessionSelector />
      </div>

      {isLoading || !stats ? (
        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[...Array(4)].map((_, i) => (
            <SkeletonCard key={i} />
          ))}
        </div>
      ) : (
        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <StatCard icon={<Users className="h-5 w-5" />} label="Total Students" value={stats.totalStudents.toLocaleString()} />
          <StatCard icon={<CheckCircle2 className="h-5 w-5" />} label="Paid" value={stats.paidStudents.toLocaleString()} tone="success" sub={`${stats.collectionPercentage}% collection rate`} />
          <StatCard icon={<Clock className="h-5 w-5" />} label="Pending" value={stats.pendingPayments.toLocaleString()} tone="warn" />
          <StatCard icon={<TrendingUp className="h-5 w-5" />} label="Total Collected" value={formatNaira(stats.totalCollectedKobo)} tone="accent" />
        </div>
      )}

      <div className="grid lg:grid-cols-3 gap-4">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Collections — Last 30 Days</CardTitle>
            <CardDescription>Successful payments by day.</CardDescription>
          </CardHeader>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={trend ?? []}>
                <defs>
                  <linearGradient id="colorTotal" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#2F6FED" stopOpacity={0.25} />
                    <stop offset="95%" stopColor="#2F6FED" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#E1E5F0" vertical={false} />
                <XAxis dataKey="date" tickFormatter={(d) => new Date(d).getDate().toString()} tick={{ fontSize: 11, fill: "#9AA5C7" }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 11, fill: "#9AA5C7" }} axisLine={false} tickLine={false} width={36} />
                <Tooltip
                  formatter={(value: number, name: string) => (name === "count" ? [value, "Payments"] : [value, name])}
                  labelFormatter={(d) => new Date(d).toLocaleDateString("en-NG", { month: "short", day: "numeric" })}
                  contentStyle={{ fontSize: 12, borderRadius: 8, border: "1px solid #E1E5F0" }}
                />
                <Area type="monotone" dataKey="count" stroke="#2F6FED" strokeWidth={2} fill="url(#colorTotal)" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Payment Methods</CardTitle>
            <CardDescription>Successful payments by channel.</CardDescription>
          </CardHeader>
          <div className="h-64 flex items-center justify-center">
            {channelBreakdown && channelBreakdown.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie data={channelBreakdown} dataKey="count" nameKey="channel" innerRadius={45} outerRadius={75} paddingAngle={2}>
                    {channelBreakdown.map((_, i) => (
                      <Cell key={i} fill={CHART_COLORS[i % CHART_COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip contentStyle={{ fontSize: 12, borderRadius: 8, border: "1px solid #E1E5F0" }} />
                </PieChart>
              </ResponsiveContainer>
            ) : (
              <p className="text-sm text-ink-400">No data yet</p>
            )}
          </div>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Department Breakdown</CardTitle>
          <CardDescription>Paid vs. total active students per department.</CardDescription>
        </CardHeader>
        <div className="h-72">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={deptBreakdown ?? []} layout="vertical" margin={{ left: 24 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#E1E5F0" horizontal={false} />
              <XAxis type="number" tick={{ fontSize: 11, fill: "#9AA5C7" }} axisLine={false} tickLine={false} />
              <YAxis type="category" dataKey="department" width={140} tick={{ fontSize: 11, fill: "#4A5480" }} axisLine={false} tickLine={false} />
              <Tooltip contentStyle={{ fontSize: 12, borderRadius: 8, border: "1px solid #E1E5F0" }} />
              <Bar dataKey="studentCount" fill="#E1E5F0" radius={[0, 4, 4, 0]} name="Total Students" />
              <Bar dataKey="paidCount" fill="#2F6FED" radius={[0, 4, 4, 0]} name="Paid" />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </Card>
    </div>
  );
}

function StatCard({ icon, label, value, sub, tone = "default" }: { icon: ReactNode; label: string; value: string; sub?: string; tone?: "default" | "success" | "warn" | "accent" }) {
  const toneClasses = {
    default: "bg-ink-50 text-ink-600",
    success: "bg-success-50 text-success-600",
    warn: "bg-warn-50 text-warn-600",
    accent: "bg-accent-50 text-accent-600",
  }[tone];
  return (
    <Card>
      <div className={`h-9 w-9 rounded-lg flex items-center justify-center mb-3 ${toneClasses}`}>{icon}</div>
      <p className="text-sm text-ink-500">{label}</p>
      <p className="font-display text-2xl font-semibold text-ink-900 mt-0.5">{value}</p>
      {sub && <p className="text-xs text-ink-400 mt-1">{sub}</p>}
    </Card>
  );
}
