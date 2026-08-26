import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { UserPlus, ShieldCheck } from "lucide-react";
import { api, getApiErrorMessage } from "../../lib/api";
import { Card, CardHeader, CardTitle, CardDescription } from "../../components/ui/Card";
import { Button } from "../../components/ui/Button";
import { Input, Select } from "../../components/ui/Input";
import { Badge } from "../../components/ui/Badge";
import { useAuth } from "../../contexts/AuthContext";

interface AdminRow {
  id: string;
  email: string;
  status: string;
  role: string;
  mfaEnabled: boolean;
  lastLoginAt: string | null;
}

export default function AdminManagementPage() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const [showForm, setShowForm] = useState(false);
  const [email, setEmail] = useState("");
  const [temporaryPassword, setTemporaryPassword] = useState("");
  const [role, setRole] = useState("ADMIN");
  const [confirmPassword, setConfirmPassword] = useState("");

  const { data } = useQuery({ queryKey: ["admins"], queryFn: async () => (await api.get<{ admins: AdminRow[] }>("/admin/admins")).data.admins });

  const create = useMutation({
    mutationFn: async () => api.post("/admin/admins", { email, temporaryPassword, role, confirmPassword }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["admins"] });
      setShowForm(false);
      setEmail("");
      setTemporaryPassword("");
      setConfirmPassword("");
    },
  });

  const suspend = useMutation({
    mutationFn: async (id: string) => api.post(`/admin/admins/${id}/suspend`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["admins"] }),
  });

  return (
    <div className="space-y-6 max-w-2xl">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="font-display text-2xl font-semibold text-ink-900">Administrators</h1>
          <p className="text-sm text-ink-500 mt-1">Who has elevated access to this system.</p>
        </div>
        <Button size="sm" onClick={() => setShowForm((s) => !s)}>
          <UserPlus className="h-4 w-4" /> New Admin
        </Button>
      </div>

      {showForm && (
        <Card>
          <CardHeader>
            <CardTitle>Create Administrator</CardTitle>
            <CardDescription>They'll be asked to change this temporary password on first login.</CardDescription>
          </CardHeader>
          <div className="space-y-3">
            <Input label="Email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
            <Input label="Temporary password" type="password" value={temporaryPassword} onChange={(e) => setTemporaryPassword(e.target.value)} />
            <Select label="Role" value={role} onChange={(e) => setRole(e.target.value)}>
              <option value="ADMIN">Administrator</option>
              <option value="FINANCE_OFFICER">Finance Officer</option>
              <option value="SUPER_ADMIN">Super Administrator</option>
            </Select>
            <Input label="Confirm your password" type="password" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} />
            {create.isError && <p className="text-sm text-danger-600">{getApiErrorMessage(create.error)}</p>}
            <Button onClick={() => create.mutate()} isLoading={create.isPending} disabled={!email || !temporaryPassword || !confirmPassword}>
              Create Administrator
            </Button>
          </div>
        </Card>
      )}

      <Card className="!p-0 overflow-hidden">
        <div className="divide-y divide-ink-50">
          {data?.map((admin) => (
            <div key={admin.id} className="px-5 py-3.5 flex items-center justify-between">
              <div>
                <p className="text-sm font-medium text-ink-800 flex items-center gap-2">
                  {admin.email}
                  {admin.mfaEnabled && <ShieldCheck className="h-3.5 w-3.5 text-success-500" />}
                </p>
                <p className="text-xs text-ink-400 mt-0.5">
                  {admin.lastLoginAt ? `Last active ${new Date(admin.lastLoginAt).toLocaleDateString()}` : "Never logged in"}
                </p>
              </div>
              <div className="flex items-center gap-3">
                <Badge>{admin.role}</Badge>
                <Badge className={admin.status === "ACTIVE" ? "bg-success-50 text-success-700 border-success-100" : "bg-danger-50 text-danger-700 border-danger-100"}>
                  {admin.status}
                </Badge>
                {admin.status === "ACTIVE" && admin.email !== user?.email && (
                  <Button size="sm" variant="ghost" onClick={() => suspend.mutate(admin.id)}>
                    Suspend
                  </Button>
                )}
              </div>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}
