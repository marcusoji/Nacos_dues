import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { UploadCloud, FileWarning, CheckCircle2, ArrowLeft } from "lucide-react";
import { api, getApiErrorMessage } from "../../lib/api";
import { Card, CardHeader, CardTitle, CardDescription } from "../../components/ui/Card";
import { Button } from "../../components/ui/Button";
import { Input } from "../../components/ui/Input";

interface ImportRow {
  matricNumber: string;
  fullName: string;
  departmentCode: string;
  facultyCode: string;
  level: string;
  email?: string;
}

interface RowError {
  row: number;
  field: string;
  message: string;
}

const EXPECTED_HEADERS = ["matricNumber", "fullName", "departmentCode", "facultyCode", "level", "email"];

function parseCsv(text: string): ImportRow[] {
  const lines = text.trim().split(/\r?\n/);
  const headers = lines[0].split(",").map((h) => h.trim());
  return lines.slice(1).map((line) => {
    const cells = line.split(",").map((c) => c.trim());
    const row: Record<string, string> = {};
    headers.forEach((h, i) => (row[h] = cells[i] ?? ""));
    return row as unknown as ImportRow;
  });
}

export default function StudentImportPage() {
  const navigate = useNavigate();
  const [fileName, setFileName] = useState("");
  const [rows, setRows] = useState<ImportRow[]>([]);
  const [confirmPassword, setConfirmPassword] = useState("");
  const [step, setStep] = useState<"upload" | "review" | "done">("upload");

  const validate = useMutation({
    mutationFn: async (rows: ImportRow[]) => (await api.post<{ totalRows: number; errors: RowError[]; validRows: number }>("/students/import/validate", { rows })).data,
  });

  const commit = useMutation({
    mutationFn: async () => api.post("/students/import/commit", { rows, fileName, confirmPassword }),
    onSuccess: () => setStep("done"),
  });

  const onFile = async (file: File) => {
    setFileName(file.name);
    const text = await file.text();
    const parsed = parseCsv(text);
    setRows(parsed);
    setStep("review");
    validate.mutate(parsed);
  };

  return (
    <div className="max-w-2xl mx-auto space-y-5">
      <button onClick={() => navigate("/admin/students")} className="flex items-center gap-1.5 text-sm text-ink-500 hover:text-ink-800">
        <ArrowLeft className="h-3.5 w-3.5" /> Back to students
      </button>

      <Card>
        <CardHeader>
          <CardTitle>Bulk Import Students</CardTitle>
          <CardDescription>
            Upload a CSV with columns: <code className="font-mono text-xs bg-ink-50 px-1.5 py-0.5 rounded">{EXPECTED_HEADERS.join(", ")}</code>
            <span className="block mt-2 text-xs text-ink-400">
              Each imported student gets a login account. They sign in with their matric number and the platform's default
              student password.
            </span>
          </CardDescription>
        </CardHeader>

        {step === "upload" && (
          <label className="flex flex-col items-center justify-center gap-2 border-2 border-dashed border-ink-200 rounded-xl py-12 cursor-pointer hover:border-accent-300 hover:bg-accent-50/30 transition-colors">
            <UploadCloud className="h-8 w-8 text-ink-300" />
            <p className="text-sm text-ink-500">Click to select a CSV file</p>
            <input type="file" accept=".csv" className="hidden" onChange={(e) => e.target.files?.[0] && onFile(e.target.files[0])} />
          </label>
        )}

        {step === "review" && (
          <div>
            <div className="flex items-center justify-between mb-4">
              <p className="text-sm text-ink-600">
                <span className="font-medium">{fileName}</span> — {rows.length} rows
              </p>
              {validate.isPending && <p className="text-xs text-ink-400">Validating…</p>}
            </div>

            {validate.data && (
              <>
                {validate.data.errors.length === 0 ? (
                  <div className="flex items-center gap-2 bg-success-50 border border-success-100 text-success-700 rounded-lg px-4 py-3 text-sm mb-4">
                    <CheckCircle2 className="h-4 w-4 shrink-0" />
                    All {validate.data.totalRows} rows are valid and ready to import.
                  </div>
                ) : (
                  <div className="mb-4">
                    <div className="flex items-center gap-2 bg-danger-50 border border-danger-100 text-danger-700 rounded-lg px-4 py-3 text-sm mb-3">
                      <FileWarning className="h-4 w-4 shrink-0" />
                      {validate.data.errors.length} issue(s) found. Fix your CSV and re-upload before importing.
                    </div>
                    <div className="max-h-56 overflow-y-auto border border-ink-100 rounded-lg divide-y divide-ink-50">
                      {validate.data.errors.map((e, i) => (
                        <div key={i} className="px-4 py-2 text-xs">
                          <span className="font-mono text-danger-600">Row {e.row}</span>
                          <span className="text-ink-400 mx-1.5">·</span>
                          <span className="text-ink-600">{e.field}:</span> <span className="text-ink-500">{e.message}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {validate.data.errors.length === 0 && (
                  <div className="border-t border-ink-100 pt-4 space-y-3">
                    <Input
                      label="Confirm your password to import"
                      type="password"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                    />
                    {commit.isError && <p className="text-sm text-danger-600 bg-danger-50 border border-danger-100 rounded-lg px-3 py-2">{getApiErrorMessage(commit.error)}</p>}
                    <div className="flex gap-2">
                      <Button onClick={() => commit.mutate()} isLoading={commit.isPending} disabled={!confirmPassword}>
                        Import {rows.length} Students
                      </Button>
                      <Button variant="secondary" onClick={() => setStep("upload")}>
                        Choose Different File
                      </Button>
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        )}

        {step === "done" && (
          <div className="text-center py-8">
            <div className="h-12 w-12 rounded-full bg-success-50 text-success-600 flex items-center justify-center mx-auto mb-3">
              <CheckCircle2 className="h-6 w-6" />
            </div>
            <p className="font-medium text-ink-800">{rows.length} students imported</p>
            <Button className="mt-5" onClick={() => navigate("/admin/students")}>
              View Students
            </Button>
          </div>
        )}
      </Card>
    </div>
  );
}
