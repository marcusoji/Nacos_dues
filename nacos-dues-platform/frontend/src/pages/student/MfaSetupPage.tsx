import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { ShieldCheck, KeyRound } from "lucide-react";
import { api, getApiErrorMessage } from "../../lib/api";
import { Card, CardHeader, CardTitle, CardDescription } from "../../components/ui/Card";
import { Button } from "../../components/ui/Button";
import { Input } from "../../components/ui/Input";
import { useAuth } from "../../contexts/AuthContext";

export default function MfaSetupPage() {
  const { user, refetch } = useAuth();
  const [enrollment, setEnrollment] = useState<{ qrDataUrl: string; secret: string } | null>(null);
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  const start = useMutation({
    mutationFn: async () => (await api.post<{ qrDataUrl: string; secret: string }>("/auth/mfa/enroll/start")).data,
    onSuccess: setEnrollment,
    onError: (err) => setError(getApiErrorMessage(err)),
  });

  const confirm = useMutation({
    mutationFn: async () => api.post("/auth/mfa/enroll/confirm", { totpCode: code }),
    onSuccess: async () => {
      setDone(true);
      await refetch();
    },
    onError: (err) => setError(getApiErrorMessage(err, "That code didn't work. Please try again.")),
  });

  return (
    <div className="max-w-md mx-auto">
      <Card>
        <CardHeader>
          <CardTitle>Two-factor authentication</CardTitle>
          <CardDescription>Add an extra layer of security to {user?.email}.</CardDescription>
        </CardHeader>

        {done || user?.mfaEnabled ? (
          <div className="text-center py-6">
            <div className="h-12 w-12 rounded-full bg-success-50 text-success-600 flex items-center justify-center mx-auto mb-3">
              <ShieldCheck className="h-6 w-6" />
            </div>
            <p className="font-medium text-ink-800">Two-factor authentication is enabled</p>
          </div>
        ) : !enrollment ? (
          <div className="text-center py-6">
            <div className="h-12 w-12 rounded-full bg-accent-50 text-accent-600 flex items-center justify-center mx-auto mb-3">
              <KeyRound className="h-6 w-6" />
            </div>
            <p className="text-sm text-ink-500 mb-5 max-w-xs mx-auto">
              You'll need an authenticator app like Google Authenticator or Authy to scan a QR code.
            </p>
            <Button onClick={() => start.mutate()} isLoading={start.isPending}>
              Set Up 2FA
            </Button>
          </div>
        ) : (
          <div>
            <div className="flex justify-center bg-white p-4 rounded-xl border border-ink-100 mb-4">
              <img src={enrollment.qrDataUrl} alt="Scan this QR code with your authenticator app" width={180} height={180} />
            </div>
            <p className="text-xs text-ink-400 text-center mb-1">Can't scan? Enter this code manually:</p>
            <p className="font-mono text-xs text-center text-ink-600 bg-ink-50 rounded-lg py-2 mb-5 break-all px-3">{enrollment.secret}</p>

            <Input
              label="Enter the 6-digit code to confirm"
              inputMode="numeric"
              maxLength={6}
              placeholder="000000"
              className="text-center font-mono tracking-[0.3em]"
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
            />
            {error && <p className="text-sm text-danger-600 bg-danger-50 border border-danger-100 rounded-lg px-3 py-2 mt-3">{error}</p>}
            <Button fullWidth className="mt-4" disabled={code.length !== 6} isLoading={confirm.isPending} onClick={() => confirm.mutate()}>
              Confirm & Enable
            </Button>
          </div>
        )}
      </Card>
    </div>
  );
}
