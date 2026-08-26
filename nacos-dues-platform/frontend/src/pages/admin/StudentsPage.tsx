import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { Search, Upload, Users } from "lucide-react";
import { api } from "../../lib/api";
import { Card } from "../../components/ui/Card";
import { Input } from "../../components/ui/Input";
import { Button } from "../../components/ui/Button";
import { Badge } from "../../components/ui/Badge";
import { EmptyState } from "../../components/ui/EmptyState";
import { Skeleton } from "../../components/ui/Skeleton";
import { useAuth } from "../../contexts/AuthContext";
import { useDebouncedValue } from "../../hooks/useDebouncedValue";
import { PERMISSIONS } from "../../constants/permissions";

interface StudentRow {
  id: string;
  matricNumber: string;
  fullName: string;
  level: string;
  status: string;
  department: { name: string };
  faculty: { name: string };
  user: { email: string; status: string } | null;
}

interface StudentsResponse {
  items: StudentRow[];
  total: number;
  page: number;
  totalPages: number;
}

export default function StudentsPage() {
  const { hasPermission } = useAuth();
  const [search, setSearch] = useState("");
  const debouncedSearch = useDebouncedValue(search);
  const [page, setPage] = useState(1);

  const onSearchChange = (value: string) => {
    setSearch(value);
    setPage(1);
  };

  const { data, isLoading } = useQuery({
    queryKey: ["admin-students", debouncedSearch, page],
    queryFn: async () => (await api.get<StudentsResponse>("/students", { params: { search: debouncedSearch || undefined, page, pageSize: 20 } })).data,
  });

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="font-display text-2xl font-semibold text-ink-900">Students</h1>
          <p className="text-sm text-ink-500 mt-1">{data ? `${data.total.toLocaleString()} registered students` : "Loading…"}</p>
        </div>
        {hasPermission(PERMISSIONS.STUDENTS_IMPORT) && (
          <Link to="/admin/students/import">
            <Button variant="secondary">
              <Upload className="h-4 w-4" /> Bulk Import
            </Button>
          </Link>
        )}
      </div>

      <div className="relative max-w-sm">
        <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-ink-300" />
        <Input placeholder="Search by name or matric number…" className="pl-10" value={search} onChange={(e) => onSearchChange(e.target.value)} />
      </div>

      <Card className="!p-0 overflow-hidden">
        {isLoading ? (
          <div className="p-6 space-y-3">
            {[...Array(6)].map((_, i) => (
              <Skeleton key={i} className="h-12 w-full" />
            ))}
          </div>
        ) : !data || data.items.length === 0 ? (
          <EmptyState icon={<Users className="h-8 w-8" />} title="No students found" description="Try a different search, or import your student list." />
        ) : (
          <>
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-ink-100 text-left text-ink-400 text-xs uppercase tracking-wide">
                  <th className="px-5 py-3 font-medium">Name</th>
                  <th className="px-5 py-3 font-medium">Matric No.</th>
                  <th className="px-5 py-3 font-medium">Department</th>
                  <th className="px-5 py-3 font-medium">Level</th>
                  <th className="px-5 py-3 font-medium">Account</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-ink-50">
                {data.items.map((s) => (
                  <tr key={s.id} className="hover:bg-ink-50/50 transition-colors">
                    <td className="px-5 py-3.5 text-ink-800 font-medium">{s.fullName}</td>
                    <td className="px-5 py-3.5 font-mono text-ink-600">{s.matricNumber}</td>
                    <td className="px-5 py-3.5 text-ink-600">{s.department.name}</td>
                    <td className="px-5 py-3.5 text-ink-600">{s.level}</td>
                    <td className="px-5 py-3.5">
                      {s.user ? <Badge>{s.user.status}</Badge> : <Badge className="bg-warn-50 text-warn-600 border-warn-100">Not claimed</Badge>}
                    </td>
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
