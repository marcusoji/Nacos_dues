import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Link } from "react-router-dom";
import { GraduationCap, MailCheck } from "lucide-react";
import { Button } from "../../components/ui/Button";
import { Input } from "../../components/ui/Input";
import { api, getApiErrorMessage } from "../../lib/api";
import { forgotPasswordSchema, ForgotPasswordFormValues } from "../../validations/auth.schema";

export default function ForgotPasswordPage() {
  const [sent, setSent] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<ForgotPasswordFormValues>({ resolver: zodResolver(forgotPasswordSchema) });

  const onSubmit = async (values: ForgotPasswordFormValues) => {
    setServerError(null);
    try {
      await api.post("/auth/forgot-password", values);
      setSent(true);
    } catch (err) {
      setServerError(getApiErrorMessage(err));
    }
  };

  return (
    <div className="min-h-screen bg-surface flex items-center justify-center p-4">
      <div className="w-full max-w-sm">
        <div className="flex items-center gap-2.5 justify-center mb-8">
          <div className="h-9 w-9 rounded-lg bg-ink-900 flex items-center justify-center">
            <GraduationCap className="h-5 w-5 text-white" strokeWidth={2.2} />
          </div>
          <span className="font-display font-semibold text-ink-900">NACOS Dues</span>
        </div>

        <div className="card p-7">
          {sent ? (
            <div className="text-center py-4">
              <div className="h-11 w-11 rounded-full bg-success-50 text-success-600 flex items-center justify-center mx-auto mb-3">
                <MailCheck className="h-5 w-5" />
              </div>
              <h1 className="font-display text-lg font-semibold text-ink-900">Check your email</h1>
              <p className="text-sm text-ink-500 mt-1.5">If that email is registered, we've sent a link to reset your password.</p>
            </div>
          ) : (
            <>
              <h1 className="font-display text-xl font-semibold text-ink-900">Reset your password</h1>
              <p className="text-sm text-ink-500 mt-1 mb-6">Enter your email and we'll send you a reset link.</p>
              <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
                <Input label="Email" type="email" placeholder="you@example.com" error={errors.email?.message} {...register("email")} />
                {serverError && <p className="text-sm text-danger-600 bg-danger-50 border border-danger-100 rounded-lg px-3 py-2">{serverError}</p>}
                <Button type="submit" fullWidth isLoading={isSubmitting}>
                  Send reset link
                </Button>
              </form>
            </>
          )}
          <p className="text-center text-sm text-ink-500 mt-5">
            <Link to="/login" className="text-accent-600 hover:text-accent-700 font-medium">
              Back to login
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}
