import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { UserPlus, ShieldCheck, ReceiptText, X } from "lucide-react";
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
  adminScopeType?: "ALL" | "FACULTY" | "DEPARTMENT" | null;
  adminScopeFaculty?: { id: string; name: string } | null;
  adminScopeDepartment?: { id: string; name: string } | null;
  directPermissions?: string[];
}

interface Faculty {
  id: string;
  name: string;
  departments: { id: string; name: string }[];
}

export default function AdminManagementPage() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const [showForm, setShowForm] = useState(false);
  const [email, setEmail] = useState("");
  const [temporaryPassword, setTemporaryPassword] = useState("");
  const [role, setRole] = useState("ADMIN");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [scopeType, setScopeType] = useState<"ALL" | "FACULTY" | "DEPARTMENT">("ALL");
  const [facultyId, setFacultyId] = useState("");
  const [departmentId, setDepartmentId] = useState("");
  const [permissionTarget, setPermissionTarget] = useState<AdminRow | null>(null);

  const { data } = useQuery({ queryKey: ["admins"], queryFn: async () => (await api.get<{ admins: AdminRow[] }>("/admin/admins")).data.admins });
  const { data: faculties } = useQuery({ queryKey: ["faculties"], queryFn: async () => (await api.get<{ faculties: Faculty[] }>("/dues/faculties")).data.faculties });
  const selectedFaculty = faculties?.find((f) => f.id === facultyId);

  const create = useMutation({
    mutationFn: async () =>
      api.post("/admin/admins", {
        email,
        temporaryPassword,
        role,
        scope: scopeType === "ALL" ? { scopeType: "ALL" } : scopeType === "FACULTY" ? { scopeType: "FACULTY", facultyId } : { scopeType: "DEPARTMENT", departmentId },
        confirmPassword,
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["admins"] });
      setShowForm(false);
      setEmail("");
      setTemporaryPassword("");
      setConfirmPassword("");
      setScopeType("ALL");
      setFacultyId("");
      setDepartmentId("");
    },
  });

  const setReceiptPermission = useMutation({
    mutationFn: async (input: { id: string; grant: boolean; confirmPassword: string }) =>
      api.put(`/admin/admins/${input.id}/permissions`, {
        permissionCodes: input.grant ? ["receipts:issue"] : [],
        confirmPassword: input.confirmPassword,
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["admins"] });
      setPermissionTarget(null);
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
            <Select label="Data scope" value={scopeType} onChange={(e) => { setScopeType(e.target.value as typeof scopeType); setFacultyId(""); setDepartmentId(""); }}>
              <option value="ALL">All faculties and departments</option>
              <option value="FACULTY">One faculty</option>
              <option value="DEPARTMENT">One department</option>
            </Select>
            {scopeType === "FACULTY" && (
              <Select label="Faculty" value={facultyId} onChange={(e) => setFacultyId(e.target.value)}>
                <option value="">Select faculty</option>
                {faculties?.map((f) => (
                  <option key={f.id} value={f.id}>{f.name}</option>
                ))}
              </Select>
            )}
            {scopeType === "DEPARTMENT" && (
              <>
                <Select label="Faculty" value={facultyId} onChange={(e) => { setFacultyId(e.target.value); setDepartmentId(""); }}>
                  <option value="">Select faculty</option>
                  {faculties?.map((f) => (
                    <option key={f.id} value={f.id}>{f.name}</option>
                  ))}
                </Select>
                <Select label="Department" value={departmentId} onChange={(e) => setDepartmentId(e.target.value)} disabled={!selectedFaculty}>
                  <option value="">Select department</option>
                  {selectedFaculty?.departments.map((d) => (
                    <option key={d.id} value={d.id}>{d.name}</option>
                  ))}
                </Select>
              </>
            )}
            <Input label="Confirm your password" type="password" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} />
            {create.isError && <p className="text-sm text-danger-600">{getApiErrorMessage(create.error)}</p>}
            <Button
              onClick={() => create.mutate()}
              isLoading={create.isPending}
              disabled={
                !email ||
                !temporaryPassword ||
                !confirmPassword ||
                (scopeType === "FACULTY" && !facultyId) ||
                (scopeType === "DEPARTMENT" && !departmentId)
              }
            >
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
                  {admin.adminScopeType === "FACULTY" && admin.adminScopeFaculty ? ` · ${admin.adminScopeFaculty.name}` : ""}
                  {admin.adminScopeType === "DEPARTMENT" && admin.adminScopeDepartment ? ` · ${admin.adminScopeDepartment.name}` : ""}
                </p>
              </div>
              <div className="flex items-center gap-3">
                <Badge>{admin.role}</Badge>
                {admin.directPermissions?.includes("receipts:issue") && (
                  <Badge className="bg-accent-50 text-accent-700 border-accent-100">
                    <ReceiptText className="h-3 w-3" /> Receipts
                  </Badge>
                )}
                <Badge className={admin.status === "ACTIVE" ? "bg-success-50 text-success-700 border-success-100" : "bg-danger-50 text-danger-700 border-danger-100"}>
                  {admin.status}
                </Badge>
                {admin.status === "ACTIVE" && admin.email !== user?.email && (
                  <>
                    <Button size="sm" variant="ghost" onClick={() => setPermissionTarget(admin)}>
                      {admin.directPermissions?.includes("receipts:issue") ? "Remove receipt access" : "Allow receipts"}
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => suspend.mutate(admin.id)}>
                      Suspend
                    </Button>
                  </>
                )}
              </div>
            </div>
          ))}
        </div>
      </Card>

      {permissionTarget && (
        <PermissionPanel
          admin={permissionTarget}
          grant={!permissionTarget.directPermissions?.includes("receipts:issue")}
          isPending={setReceiptPermission.isPending}
          error={setReceiptPermission.isError ? getApiErrorMessage(setReceiptPermission.error) : null}
          onClose={() => setPermissionTarget(null)}
          onSubmit={(confirmPassword) =>
            setReceiptPermission.mutate({
              id: permissionTarget.id,
              grant: !permissionTarget.directPermissions?.includes("receipts:issue"),
              confirmPassword,
            })
          }
        />
      )}
    </div>
  );
}

function PermissionPanel({
  admin,
  grant,
  isPending,
  error,
  onClose,
  onSubmit,
}: {
  admin: AdminRow;
  grant: boolean;
  isPending: boolean;
  error: string | null;
  onClose: () => void;
  onSubmit: (confirmPassword: string) => void;
}) {
  const [confirmPassword, setConfirmPassword] = useState("");
  return (
    <Card className="border-accent-100">
      <CardHeader className="flex flex-row items-center justify-between !mb-4">
        <div>
          <CardTitle>{grant ? "Allow" : "Remove"} receipt issuance for {admin.email}</CardTitle>
          <CardDescription>
            {grant
              ? "This admin will be able to issue receipts and set the receipt year for previous sessions."
              : "This admin will lose the ability to issue or backdate receipts."}
          </CardDescription>
        </div>
        <button onClick={onClose} className="text-ink-400 hover:text-ink-700">
          <X className="h-5 w-5" />
        </button>
      </CardHeader>
      <Input label="Confirm your password" type="password" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} />
      {error && <p className="text-sm text-danger-600 mt-3">{error}</p>}
      <div className="mt-4">
        <Button onClick={() => onSubmit(confirmPassword)} isLoading={isPending} disabled={!confirmPassword}>
          {grant ? "Grant receipt access" : "Remove receipt access"}
        </Button>
      </div>
    </Card>
  );
}
