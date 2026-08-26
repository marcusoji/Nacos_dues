import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Plus, Wallet, CalendarClock, X } from "lucide-react";
import { api, getApiErrorMessage } from "../../lib/api";
import { formatNaira } from "../../types";
import { Card, CardHeader, CardTitle, CardDescription } from "../../components/ui/Card";
import { Button } from "../../components/ui/Button";
import { Input, Select } from "../../components/ui/Input";
import { Badge } from "../../components/ui/Badge";
import { useAuth } from "../../contexts/AuthContext";
import { PERMISSIONS } from "../../constants/permissions";

interface DuesRow {
  id: string;
  title: string;
  amountKobo: string;
  isActive: boolean;
  session: { id: string; name: string };
}
interface SessionRow {
  id: string;
  name: string;
  isCurrent: boolean;
  startDate: string;
  endDate: string;
}

export default function DuesManagementPage() {
  const { hasPermission } = useAuth();
  const qc = useQueryClient();
  const [showNewDues, setShowNewDues] = useState(false);
  const [showNewSession, setShowNewSession] = useState(false);

  const { data: dues } = useQuery({ queryKey: ["admin-dues"], queryFn: async () => (await api.get<{ dues: DuesRow[] }>("/dues")).data.dues });
  const { data: sessions } = useQuery({ queryKey: ["sessions"], queryFn: async () => (await api.get<{ sessions: SessionRow[] }>("/dues/sessions")).data.sessions });

  const setCurrent = useMutation({
    mutationFn: async (id: string) => api.post(`/dues/sessions/${id}/set-current`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["sessions"] }),
  });

  const canManage = hasPermission(PERMISSIONS.DUES_MANAGE);
  const canManageSessions = hasPermission(PERMISSIONS.SESSIONS_MANAGE);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-semibold text-ink-900">Dues & Sessions</h1>
        <p className="text-sm text-ink-500 mt-1">Configure what students owe, and which academic session is active.</p>
      </div>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between !mb-4">
          <div>
            <CardTitle>Academic Sessions</CardTitle>
            <CardDescription>Only one session is "current" at a time — that's what students see.</CardDescription>
          </div>
          {canManageSessions && (
            <Button size="sm" variant="secondary" onClick={() => setShowNewSession(true)}>
              <Plus className="h-4 w-4" /> New Session
            </Button>
          )}
        </CardHeader>
        <div className="space-y-2">
          {sessions?.map((s) => (
            <div key={s.id} className="flex items-center justify-between px-4 py-3 rounded-lg border border-ink-100">
              <div className="flex items-center gap-3">
                <CalendarClock className="h-4 w-4 text-ink-400" />
                <span className="font-medium text-ink-800">{s.name}</span>
                {s.isCurrent && <Badge className="bg-success-50 text-success-700 border-success-100">Current</Badge>}
              </div>
              {!s.isCurrent && canManageSessions && (
                <Button size="sm" variant="ghost" onClick={() => setCurrent.mutate(s.id)} isLoading={setCurrent.isPending}>
                  Make Current
                </Button>
              )}
            </div>
          ))}
        </div>
        {showNewSession && <NewSessionForm onClose={() => setShowNewSession(false)} onCreated={() => qc.invalidateQueries({ queryKey: ["sessions"] })} />}
      </Card>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between !mb-4">
          <div>
            <CardTitle>Dues</CardTitle>
            <CardDescription>What students are charged, per session.</CardDescription>
          </div>
          {canManage && (
            <Button size="sm" variant="secondary" onClick={() => setShowNewDues(true)}>
              <Plus className="h-4 w-4" /> New Dues
            </Button>
          )}
        </CardHeader>
        <div className="space-y-2">
          {dues?.map((d) => (
            <div key={d.id} className="flex items-center justify-between px-4 py-3 rounded-lg border border-ink-100">
              <div className="flex items-center gap-3">
                <Wallet className="h-4 w-4 text-ink-400" />
                <div>
                  <p className="font-medium text-ink-800">{d.title}</p>
                  <p className="text-xs text-ink-400">{d.session.name}</p>
                </div>
              </div>
              <div className="flex items-center gap-3">
                <span className="font-mono font-medium text-ink-800">{formatNaira(d.amountKobo)}</span>
                {!d.isActive && <Badge className="bg-ink-50 text-ink-400">Inactive</Badge>}
              </div>
            </div>
          ))}
          {dues?.length === 0 && <p className="text-sm text-ink-400 text-center py-6">No dues configured yet.</p>}
        </div>
        {showNewDues && sessions && (
          <NewDuesForm sessions={sessions} onClose={() => setShowNewDues(false)} onCreated={() => qc.invalidateQueries({ queryKey: ["admin-dues"] })} />
        )}
      </Card>
    </div>
  );
}

function NewSessionForm({ onClose, onCreated }: { onClose: () => void; onCreated: () => void }) {
  const [name, setName] = useState("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [makeCurrent, setMakeCurrent] = useState(true);

  const create = useMutation({
    mutationFn: async () => api.post("/dues/sessions", { name, startDate, endDate, makeCurrent }),
    onSuccess: () => {
      onCreated();
      onClose();
    },
  });

  return (
    <div className="mt-4 pt-4 border-t border-ink-100 space-y-3">
      <div className="flex items-center justify-between">
        <p className="text-sm font-medium text-ink-700">New session</p>
        <button onClick={onClose} className="text-ink-400 hover:text-ink-700">
          <X className="h-4 w-4" />
        </button>
      </div>
      <div className="grid sm:grid-cols-3 gap-3">
        <Input label="Name" placeholder="2027/2028" value={name} onChange={(e) => setName(e.target.value)} />
        <Input label="Start date" type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} />
        <Input label="End date" type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} />
      </div>
      <label className="flex items-center gap-2 text-sm text-ink-600">
        <input type="checkbox" checked={makeCurrent} onChange={(e) => setMakeCurrent(e.target.checked)} className="rounded border-ink-300" />
        Make this the current session
      </label>
      {create.isError && <p className="text-sm text-danger-600">{getApiErrorMessage(create.error)}</p>}
      <Button size="sm" onClick={() => create.mutate()} isLoading={create.isPending} disabled={!name || !startDate || !endDate}>
        Create Session
      </Button>
    </div>
  );
}

function NewDuesForm({ sessions, onClose, onCreated }: { sessions: SessionRow[]; onClose: () => void; onCreated: () => void }) {
  const [sessionId, setSessionId] = useState(sessions.find((s) => s.isCurrent)?.id ?? sessions[0]?.id ?? "");
  const [title, setTitle] = useState("");
  const [amountNaira, setAmountNaira] = useState("");

  const create = useMutation({
    mutationFn: async () => api.post("/dues", { sessionId, title, amountNaira: Number(amountNaira), scope: { type: "ALL" } }),
    onSuccess: () => {
      onCreated();
      onClose();
    },
  });

  return (
    <div className="mt-4 pt-4 border-t border-ink-100 space-y-3">
      <div className="flex items-center justify-between">
        <p className="text-sm font-medium text-ink-700">New dues</p>
        <button onClick={onClose} className="text-ink-400 hover:text-ink-700">
          <X className="h-4 w-4" />
        </button>
      </div>
      <div className="grid sm:grid-cols-3 gap-3">
        <Select label="Session" value={sessionId} onChange={(e) => setSessionId(e.target.value)}>
          {sessions.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </Select>
        <Input label="Title" placeholder="NACOS Dues" value={title} onChange={(e) => setTitle(e.target.value)} />
        <Input label="Amount (₦)" type="number" placeholder="5000" value={amountNaira} onChange={(e) => setAmountNaira(e.target.value)} />
      </div>
      {create.isError && <p className="text-sm text-danger-600">{getApiErrorMessage(create.error)}</p>}
      <Button size="sm" onClick={() => create.mutate()} isLoading={create.isPending} disabled={!title || !amountNaira}>
        Create Dues
      </Button>
    </div>
  );
}
