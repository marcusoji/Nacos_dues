import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Link, useNavigate } from "react-router-dom";
import { ShieldCheck, LockKeyhole } from "lucide-react";
import { Button } from "../../components/ui/Button";
import { Input } from "../../components/ui/Input";
import { api, getApiErrorMessage } from "../../lib/api";
import { useAuth } from "../../contexts/AuthContext";
import { loginSchema, LoginFormValues } from "../../validations/auth.schema";

export default function AdminLoginPage() {
  const navigate = useNavigate();
  const { refetch } = useAuth();
  const [serverError, setServerError] = useState<string | null>(null);
  const [mfaUserId, setMfaUserId] = useState<string | null>(null);
  const [totpCode, setTotpCode] = useState("");
  const [mfaSubmitting, setMfaSubmitting] = useState(false);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginFormValues>({ resolver: zodResolver(loginSchema) });

  const onSubmit = async (values: LoginFormValues) => {
    setServerError(null);
    try {
      const { data } = await api.post("/auth/login", values);
      if (data.mfaRequired) {
        setMfaUserId(data.userId);
        return;
      }
      await refetch();
      navigate("/admin", { replace: true });
    } catch (err) {
      setServerError(getApiErrorMessage(err, "Invalid email or password."));
    }
  };

  const submitMfa = async () => {
    if (!mfaUserId) return;
    setMfaSubmitting(true);
    setServerError(null);
    try {
      await api.post("/auth/mfa/verify", { userId: mfaUserId, totpCode });
      await refetch();
      navigate("/admin", { replace: true });
    } catch (err) {
      setServerError(getApiErrorMessage(err, "Invalid code."));
    } finally {
      setMfaSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-ink-950 flex items-center justify-center p-4">
      <div className="w-full max-w-sm">
        <div className="flex items-center gap-2.5 justify-center mb-8">
          <div className="h-9 w-9 rounded-lg bg-white/10 flex items-center justify-center">
            <LockKeyhole className="h-4.5 w-4.5 text-white" />
          </div>
          <span className="font-display font-semibold text-white">NACOS Admin</span>
        </div>

        <div className="bg-ink-900 border border-white/10 rounded-xl p-7">
          {!mfaUserId ? (
            <>
              <h1 className="font-display text-xl font-semibold text-white">Administrator sign in</h1>
              <p className="text-sm text-ink-300 mt-1 mb-6">Restricted access. All sign-ins are logged.</p>

              <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
                <div>
                  <label className="block text-sm font-medium text-ink-200 mb-1.5">Email</label>
                  <input
                    type="email"
                    className="w-full rounded-lg border border-white/15 bg-white/5 px-3.5 py-2.5 text-sm text-white placeholder:text-ink-400 focus:outline-none focus:ring-2 focus:ring-accent-500 focus:border-accent-500"
                    placeholder="admin@nacos.org"
                    {...register("email")}
                  />
                  {errors.email && <p className="mt-1.5 text-xs text-danger-400">{errors.email.message}</p>}
                </div>
                <div>
                  <label className="block text-sm font-medium text-ink-200 mb-1.5">Password</label>
                  <input
                    type="password"
                    className="w-full rounded-lg border border-white/15 bg-white/5 px-3.5 py-2.5 text-sm text-white placeholder:text-ink-400 focus:outline-none focus:ring-2 focus:ring-accent-500 focus:border-accent-500"
                    placeholder="••••••••"
                    {...register("password")}
                  />
                  {errors.password && <p className="mt-1.5 text-xs text-danger-400">{errors.password.message}</p>}
                </div>

                {serverError && <p className="text-sm text-danger-300 bg-danger-500/10 border border-danger-500/20 rounded-lg px-3 py-2">{serverError}</p>}

                <Button type="submit" fullWidth isLoading={isSubmitting}>
                  Sign In
                </Button>
              </form>
            </>
          ) : (
            <>
              <div className="h-10 w-10 rounded-lg bg-accent-500/15 text-accent-300 flex items-center justify-center mb-3">
                <ShieldCheck className="h-5 w-5" />
              </div>
              <h1 className="font-display text-xl font-semibold text-white">Two-factor verification</h1>
              <p className="text-sm text-ink-300 mt-1 mb-6">Enter the 6-digit code from your authenticator app.</p>

              <input
                inputMode="numeric"
                maxLength={6}
                placeholder="000000"
                className="w-full rounded-lg border border-white/15 bg-white/5 px-3.5 py-3 text-center text-lg tracking-[0.3em] font-mono text-white placeholder:text-ink-500 focus:outline-none focus:ring-2 focus:ring-accent-500"
                value={totpCode}
                onChange={(e) => setTotpCode(e.target.value.replace(/\D/g, ""))}
              />
              {serverError && <p className="text-sm text-danger-300 bg-danger-500/10 border border-danger-500/20 rounded-lg px-3 py-2 mt-3">{serverError}</p>}
              <Button fullWidth className="mt-4" isLoading={mfaSubmitting} disabled={totpCode.length !== 6} onClick={submitMfa}>
                Verify
              </Button>
            </>
          )}
        </div>

        <p className="text-center text-xs text-ink-400 mt-6">
          <Link to="/" className="hover:text-ink-200">
            ← Back to NACOS Dues
          </Link>
        </p>
      </div>
    </div>
  );
}
