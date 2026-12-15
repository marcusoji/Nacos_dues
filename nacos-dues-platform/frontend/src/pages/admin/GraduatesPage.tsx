import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { GraduationCap, CalendarPlus, X } from "lucide-react";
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
import { GraduateRow } from "../../types";

interface GraduatesResponse {
  items: GraduateRow[];
  total: number;
  page: number;
  totalPages: number;
}

interface SessionRow {
  id: string;
  name: string;
  isCurrent: boolean;
}

export default function GraduatesPage() {
  const qc = useQueryClient();
  const { hasPermission } = useAuth();
  const [search, setSearch] = useState("");
  const debouncedSearch = useDebouncedValue(search, 300);
  const [page, setPage] = useState(1);
  const [active, setActive] = useState<GraduateRow | null>(null);

  const canManage = hasPermission(PERMISSIONS.GRADUATES_MANAGE);

  const { data, isLoading } = useQuery({
    queryKey: ["graduates", debouncedSearch, page],
    queryFn: async () =>
      (
        await api.get<GraduatesResponse>("/students/graduates", {
          params: { search: debouncedSearch || undefined, page, pageSize: 25 },
        })
      ).data,
  });

  const { data: sessions } = useQuery({
    queryKey: ["sessions"],
    queryFn: async () => (await api.get<{ sessions: SessionRow[] }>("/dues/sessions")).data.sessions,
  });

  const grant = useMutation({
    mutationFn: async (input: { sessionId: string; note: string; confirmPassword: string }) =>
      api.post(`/students/${active?.id}/extension`, input),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["graduates"] });
      setActive(null);
    },
  });

  const revoke = useMutation({
    mutationFn: async (id: string) => api.delete(`/students/${id}/extension`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["graduates"] }),
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-semibold text-ink-900">Graduates</h1>
        <p className="text-sm text-ink-500 mt-1">
          Students who completed 400 level dues and moved to graduate status. Grant an extension when a graduate still needs
          to pay in a later session.
        </p>
      </div>

      <div className="max-w-sm">
        <Input label="Search" placeholder="Name or matric number" value={search} onChange={(e) => setSearch(e.target.value)} />
      </div>

      <Card className="!p-0 overflow-hidden">
        <CardHeader className="px-5 pt-5">
          <CardTitle>Graduate register</CardTitle>
          <CardDescription>{data ? `${data.total} graduate${data.total === 1 ? "" : "s"}` : "Loading…"}</CardDescription>
        </CardHeader>

        {isLoading ? (
          <div className="p-5 space-y-2">
            {[...Array(5)].map((_, i) => (
              <Skeleton key={i} className="h-12 w-full" />
            ))}
          </div>
        ) : !data || data.items.length === 0 ? (
          <EmptyState
            icon={<GraduationCap className="h-6 w-6" />}
            title="No graduates yet"
            description="A student appears here automatically after paying their 400 level dues."
          />
        ) : (
          <div className="divide-y divide-ink-50">
            {data.items.map((student) => (
              <div key={student.id} className="px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-medium text-ink-800">
                    {student.fullName} <span className="text-ink-400 font-normal">· {student.matricNumber}</span>
                  </p>
                  <p className="text-xs text-ink-500 mt-0.5">
                    {student.department.name} · {student.faculty.name} · {student.level}
                  </p>
                  <p className="text-xs text-ink-400 mt-1">
                    {student.graduatedAt ? `Graduated ${new Date(student.graduatedAt).toLocaleDateString()}` : "Graduated"}
                    {student.hasExtension && student.extensionSession ? ` · Extension: ${student.extensionSession.name}` : ""}
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {student.hasExtension ? (
                    <Badge className="bg-accent-50 text-accent-700 border-accent-100">Extension</Badge>
                  ) : (
                    <Badge className="bg-success-50 text-success-700 border-success-100">Graduated</Badge>
                  )}
                  {canManage && !student.hasExtension && (
                    <Button size="sm" variant="secondary" onClick={() => setActive(student)}>
                      <CalendarPlus className="h-4 w-4" /> Grant extension
                    </Button>
                  )}
                  {canManage && student.hasExtension && (
                    <Button size="sm" variant="ghost" onClick={() => revoke.mutate(student.id)} isLoading={revoke.isPending}>
                      <X className="h-4 w-4" /> Revoke
                    </Button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>

      {data && data.totalPages > 1 && (
        <div className="flex items-center justify-between">
          <Button size="sm" variant="secondary" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
            Previous
          </Button>
          <span className="text-sm text-ink-500">
            Page {page} of {data.totalPages}
          </span>
          <Button size="sm" variant="secondary" disabled={page >= data.totalPages} onClick={() => setPage((p) => p + 1)}>
            Next
          </Button>
        </div>
      )}

      {active && sessions && (
        <ExtensionPanel
          student={active}
          sessions={sessions}
          isPending={grant.isPending}
          error={grant.isError ? getApiErrorMessage(grant.error) : null}
          onClose={() => setActive(null)}
          onSubmit={(input) => grant.mutate(input)}
        />
      )}
    </div>
  );
}

function ExtensionPanel({
  student,
  sessions,
  isPending,
  error,
  onClose,
  onSubmit,
}: {
  student: GraduateRow;
  sessions: SessionRow[];
  isPending: boolean;
  error: string | null;
  onClose: () => void;
  onSubmit: (input: { sessionId: string; note: string; confirmPassword: string }) => void;
}) {
  const [sessionId, setSessionId] = useState(sessions.find((s) => s.isCurrent)?.id ?? sessions[0]?.id ?? "");
  const [note, setNote] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  return (
    <Card className="border-accent-100">
      <CardHeader className="flex flex-row items-center justify-between !mb-4">
        <div>
          <CardTitle>Grant extension to {student.fullName}</CardTitle>
          <CardDescription>The graduate will be able to pay dues for the selected session.</CardDescription>
        </div>
        <button onClick={onClose} className="text-ink-400 hover:text-ink-700">
          <X className="h-5 w-5" />
        </button>
      </CardHeader>
      <div className="grid sm:grid-cols-2 gap-3">
        <Select label="Extension session" value={sessionId} onChange={(e) => setSessionId(e.target.value)}>
          {sessions.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </Select>
        <Input label="Note (optional)" value={note} onChange={(e) => setNote(e.target.value)} />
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
      <div className="mt-4">
        <Button
          onClick={() => onSubmit({ sessionId, note, confirmPassword })}
          isLoading={isPending}
          disabled={!sessionId || !confirmPassword}
        >
          <CalendarPlus className="h-4 w-4" /> Grant extension
        </Button>
      </div>
    </Card>
  );
}
