import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { ShieldCheck } from "lucide-react";
import { BrandMark } from "../../components/ui/BrandMark";
import { Button } from "../../components/ui/Button";
import { Input } from "../../components/ui/Input";
import { api } from "../../lib/api";
import { getApiErrorMessage } from "../../lib/api";
import { useAuth } from "../../contexts/AuthContext";
import { studentLoginSchema, StudentLoginFormValues } from "../../validations/auth.schema";

export default function LoginPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const { refetch } = useAuth();
  const [serverError, setServerError] = useState<string | null>(null);
  const [mfaUserId, setMfaUserId] = useState<string | null>(null);
  const [totpCode, setTotpCode] = useState("");
  const [mfaSubmitting, setMfaSubmitting] = useState(false);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<StudentLoginFormValues>({ resolver: zodResolver(studentLoginSchema) });

  const redirectTo = (location.state as { from?: Location })?.from?.pathname ?? "/dashboard";

  const onSubmit = async (values: StudentLoginFormValues) => {
    setServerError(null);
    try {
      const { data } = await api.post("/auth/login", values);
      if (data.mfaRequired) {
        setMfaUserId(data.userId);
        return;
      }
      await refetch();
      navigate(redirectTo, { replace: true });
    } catch (err) {
      setServerError(getApiErrorMessage(err, "Invalid matric number or password."));
    }
  };

  const submitMfa = async () => {
    if (!mfaUserId) return;
    setMfaSubmitting(true);
    setServerError(null);
    try {
      await api.post("/auth/mfa/verify", { userId: mfaUserId, totpCode });
      await refetch();
      navigate(redirectTo, { replace: true });
    } catch (err) {
      setServerError(getApiErrorMessage(err, "Invalid code. Please try again."));
    } finally {
      setMfaSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-surface flex items-center justify-center p-4">
      <div className="w-full max-w-sm">
        <div className="flex justify-center mb-8"><BrandMark size="md" /></div>

        <div className="card p-7">
          {!mfaUserId ? (
            <>
              <h1 className="font-display text-xl font-semibold text-ink-900">Student login</h1>
              <p className="text-sm text-ink-500 mt-1 mb-6">
                Use your matric number and the default password issued by your department.
              </p>

              <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
                <Input
                  label="Matric number"
                  placeholder="e.g. CSC/2022/041"
                  autoComplete="username"
                  error={errors.matricNumber?.message}
                  {...register("matricNumber")}
                />
                <Input
                  label="Password"
                  type="password"
                  placeholder="••••••••"
                  autoComplete="current-password"
                  error={errors.password?.message}
                  {...register("password")}
                />

                {serverError && <p className="text-sm text-danger-600 bg-danger-50 border border-danger-100 rounded-lg px-3 py-2">{serverError}</p>}

                <Button type="submit" fullWidth isLoading={isSubmitting}>
                  Log In
                </Button>
              </form>

              <div className="flex items-center justify-between mt-5 text-sm">
                <Link to="/forgot-password" className="text-accent-600 hover:text-accent-700 font-medium">
                  Forgot password?
                </Link>
                <Link to="/register" className="text-ink-500 hover:text-ink-800">
                  Not on the list? Create account
                </Link>
              </div>
            </>
          ) : (
            <>
              <div className="h-10 w-10 rounded-lg bg-accent-50 text-accent-600 flex items-center justify-center mb-3">
                <ShieldCheck className="h-5 w-5" />
              </div>
              <h1 className="font-display text-xl font-semibold text-ink-900">Two-factor verification</h1>
              <p className="text-sm text-ink-500 mt-1 mb-6">Enter the 6-digit code from your authenticator app.</p>

              <Input
                label="Authentication code"
                inputMode="numeric"
                maxLength={6}
                placeholder="000000"
                className="text-center text-lg tracking-[0.3em] font-mono"
                value={totpCode}
                onChange={(e) => setTotpCode(e.target.value.replace(/\D/g, ""))}
              />
              {serverError && <p className="text-sm text-danger-600 bg-danger-50 border border-danger-100 rounded-lg px-3 py-2 mt-3">{serverError}</p>}
              <Button fullWidth className="mt-4" isLoading={mfaSubmitting} disabled={totpCode.length !== 6} onClick={submitMfa}>
                Verify
              </Button>
            </>
          )}
        </div>

        <p className="text-center text-xs text-ink-400 mt-6">
          NACOS staff?{" "}
          <Link to="/admin/login" className="text-ink-600 hover:text-ink-800 font-medium">
            Admin login
          </Link>
        </p>
      </div>
    </div>
  );
}
