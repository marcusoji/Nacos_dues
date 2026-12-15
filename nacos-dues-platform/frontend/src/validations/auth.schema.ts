import { z } from "zod";

export const studentLoginSchema = z.object({
  matricNumber: z
    .string()
    .trim()
    .min(4, "Enter a valid matric number")
    .regex(/^[A-Za-z0-9/-]+$/, "Matric number contains invalid characters"),
  password: z.string().min(1, "Password is required"),
});
export type StudentLoginFormValues = z.infer<typeof studentLoginSchema>;

export const adminLoginSchema = z.object({
  email: z.string().email("Enter a valid email address"),
  password: z.string().min(1, "Password is required"),
});
export type AdminLoginFormValues = z.infer<typeof adminLoginSchema>;

export const registerSchema = z
  .object({
    fullName: z.string().min(3, "Enter your full name"),
    matricNumber: z
      .string()
      .min(4, "Enter a valid matric number")
      .regex(/^[A-Za-z0-9/-]+$/, "Matric number contains invalid characters"),
    departmentId: z.string().min(1, "Select your department"),
    level: z.string().min(1, "Select your level"),
    email: z.string().email("Enter a valid email address"),
    phone: z.string().optional(),
    password: z.string().min(10, "Password must be at least 10 characters"),
    confirmPassword: z.string(),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: "Passwords do not match",
    path: ["confirmPassword"],
  });
export type RegisterFormValues = z.infer<typeof registerSchema>;

export const forgotPasswordSchema = z.object({
  email: z.string().email("Enter a valid email address"),
});
export type ForgotPasswordFormValues = z.infer<typeof forgotPasswordSchema>;

export const resetPasswordSchema = z
  .object({
    newPassword: z.string().min(10, "Password must be at least 10 characters"),
    confirmPassword: z.string(),
  })
  .refine((data) => data.newPassword === data.confirmPassword, {
    message: "Passwords do not match",
    path: ["confirmPassword"],
  });
export type ResetPasswordFormValues = z.infer<typeof resetPasswordSchema>;
