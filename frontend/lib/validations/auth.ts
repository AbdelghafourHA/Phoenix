import { z } from "zod";

// The same limits as the backend (backend/utils/password.ts)
export const PASSWORD_MIN = 8;
export const PASSWORD_MAX = 64;

// The texts come from the translation files, so the schemas are built per page
export type LoginMessages = { emailInvalid: string; passwordRequired: string };

export type PasswordMessages = { passwordMin: string; passwordMax: string };

export type RegisterMessages = PasswordMessages & {
  emailInvalid: string;
  nameMin: string;
  passwordsMismatch: string;
};

// Login only asks for a password: accounts created before the 8-character
// rule keep working until their owner changes the password.
export const makeLoginSchema = (m: LoginMessages) =>
  z.object({
    email: z.string().trim().toLowerCase().email({ message: m.emailInvalid }),
    password: z.string().min(1, { message: m.passwordRequired }),
  });

export const makePasswordSchema = (m: PasswordMessages) =>
  z
    .string()
    .min(PASSWORD_MIN, { message: m.passwordMin })
    .max(PASSWORD_MAX, { message: m.passwordMax });

export const makeRegisterSchema = (m: RegisterMessages) =>
  z
    .object({
      name: z.string().min(3, { message: m.nameMin }),
      email: z.string().trim().toLowerCase().email({ message: m.emailInvalid }),
      password: makePasswordSchema(m),
      confirmPassword: z.string(),
    })
    .refine((data) => data.password === data.confirmPassword, {
      message: m.passwordsMismatch,
      path: ["confirmPassword"],
    });

export const makeForgotSchema = (m: { emailInvalid: string }) =>
  z.object({
    email: z.string().trim().toLowerCase().email({ message: m.emailInvalid }),
  });

export const makeResetSchema = (m: PasswordMessages & { mismatch: string }) =>
  z
    .object({
      password: makePasswordSchema(m),
      confirmPassword: z.string(),
    })
    .refine((data) => data.password === data.confirmPassword, {
      message: m.mismatch,
      path: ["confirmPassword"],
    });

export type LoginValues = z.infer<ReturnType<typeof makeLoginSchema>>;
export type RegisterValues = z.infer<ReturnType<typeof makeRegisterSchema>>;
export type ForgotValues = z.infer<ReturnType<typeof makeForgotSchema>>;
export type ResetValues = z.infer<ReturnType<typeof makeResetSchema>>;
