import { z } from "zod";

export const registerSchema = z.object({
  email: z.string().email().max(255).toLowerCase(),
  password: z.string().min(10).max(128),
  matricNumber: z
    .string()
    .trim()
    .min(4)
    .max(20)
    .regex(/^[A-Za-z0-9/-]+$/, "Matric number contains invalid characters"),
  fullName: z.string().trim().min(3).max(120),
  departmentId: z.string().uuid(),
  level: z.string().trim().min(1).max(10),
  phone: z
    .string()
    .trim()
    .regex(/^\+?[0-9]{10,15}$/)
    .optional(),
});

export const loginSchema = z
  .object({
    // Students sign in with their matric number; admins sign in with email.
    email: z.string().trim().email().max(255).toLowerCase().optional(),
    matricNumber: z
      .string()
      .trim()
      .min(4)
      .max(20)
      .regex(/^[A-Za-z0-9/-]+$/, "Matric number contains invalid characters")
      .optional(),
    password: z.string().min(1).max(128),
  })
  .refine((data) => Boolean(data.email) !== Boolean(data.matricNumber), {
    message: "Enter either your matric number or your email.",
    path: ["matricNumber"],
  });

export const mfaVerifySchema = z.object({
  userId: z.string().uuid(),
  totpCode: z.string().length(6).regex(/^[0-9]+$/),
});

export const mfaEnrollConfirmSchema = z.object({
  totpCode: z.string().length(6).regex(/^[0-9]+$/),
});

export const forgotPasswordSchema = z.object({
  email: z.string().email().max(255).toLowerCase(),
});

export const resetPasswordSchema = z.object({
  token: z.string().min(20),
  newPassword: z.string().min(10).max(128),
});
