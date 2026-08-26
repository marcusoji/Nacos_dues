import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { GraduationCap } from "lucide-react";
import { Button } from "../../components/ui/Button";
import { Input, Select } from "../../components/ui/Input";
import { api, getApiErrorMessage } from "../../lib/api";
import { useAuth } from "../../contexts/AuthContext";
import { registerSchema, RegisterFormValues } from "../../validations/auth.schema";

const LEVELS = ["100", "200", "300", "400", "500"];

interface Faculty {
  id: string;
  name: string;
  departments: { id: string; name: string }[];
}

export default function RegisterPage() {
  const navigate = useNavigate();
  const { refetch } = useAuth();
  const [serverError, setServerError] = useState<string | null>(null);

  const { data: faculties, isLoading: loadingFaculties } = useQuery({
    queryKey: ["faculties", "public"],
    queryFn: async () => (await api.get<{ faculties: Faculty[] }>("/dues/faculties")).data.faculties,
  });

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<RegisterFormValues>({ resolver: zodResolver(registerSchema) });

  const onSubmit = async (values: RegisterFormValues) => {
    setServerError(null);
    try {
      const { fullName, matricNumber, departmentId, level, email, phone, password } = values;
      await api.post("/auth/register", { fullName, matricNumber, departmentId, level, email, phone: phone || undefined, password });
      await refetch();
      navigate("/dashboard", { replace: true });
    } catch (err) {
      setServerError(getApiErrorMessage(err, "We couldn't create your account. Please check your details."));
    }
  };

  return (
    <div className="min-h-screen bg-surface flex items-center justify-center p-4 py-10">
      <div className="w-full max-w-md">
        <div className="flex items-center gap-2.5 justify-center mb-8">
          <div className="h-9 w-9 rounded-lg bg-ink-900 flex items-center justify-center">
            <GraduationCap className="h-5 w-5 text-white" strokeWidth={2.2} />
          </div>
          <span className="font-display font-semibold text-ink-900">NACOS Dues</span>
        </div>

        <div className="card p-7">
          <h1 className="font-display text-xl font-semibold text-ink-900">Create your account</h1>
          <p className="text-sm text-ink-500 mt-1 mb-6">Verify your identity once to pay dues every session.</p>

          <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
            <Input label="Full name" placeholder="As it appears on your ID" error={errors.fullName?.message} {...register("fullName")} />
            <Input label="Matric number" placeholder="e.g. CSC/2022/041" error={errors.matricNumber?.message} {...register("matricNumber")} />

            <Select label="Department" error={errors.departmentId?.message} disabled={loadingFaculties} {...register("departmentId")}>
              <option value="">{loadingFaculties ? "Loading departments…" : "Select your department"}</option>
              {faculties?.map((faculty) => (
                <optgroup key={faculty.id} label={faculty.name}>
                  {faculty.departments.map((dept) => (
                    <option key={dept.id} value={dept.id}>
                      {dept.name}
                    </option>
                  ))}
                </optgroup>
              ))}
            </Select>

            <Select label="Level" error={errors.level?.message} {...register("level")}>
              <option value="">Select your level</option>
              {LEVELS.map((lvl) => (
                <option key={lvl} value={lvl}>
                  {lvl} Level
                </option>
              ))}
            </Select>

            <Input label="Email" type="email" placeholder="you@example.com" error={errors.email?.message} {...register("email")} />
            <Input label="Phone (optional)" type="tel" placeholder="+234..." error={errors.phone?.message} {...register("phone")} />
            <Input label="Password" type="password" placeholder="At least 10 characters" error={errors.password?.message} {...register("password")} />
            <Input label="Confirm password" type="password" error={errors.confirmPassword?.message} {...register("confirmPassword")} />

            {serverError && <p className="text-sm text-danger-600 bg-danger-50 border border-danger-100 rounded-lg px-3 py-2">{serverError}</p>}

            <Button type="submit" fullWidth isLoading={isSubmitting}>
              Create Account
            </Button>
          </form>

          <p className="text-center text-sm text-ink-500 mt-5">
            Already have an account?{" "}
            <Link to="/login" className="text-accent-600 hover:text-accent-700 font-medium">
              Log in
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}
