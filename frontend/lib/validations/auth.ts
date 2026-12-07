import { z } from "zod";

// The texts come from the translation files, so the schemas are built per page
export type LoginMessages = { emailInvalid: string; passwordMin: string };
export type RegisterMessages = LoginMessages & {
  nameMin: string;
  passwordsMismatch: string;
};

export const makeLoginSchema = (m: LoginMessages) =>
  z.object({
    email: z.string().trim().toLowerCase().email({ message: m.emailInvalid }),
    password: z.string().min(6, { message: m.passwordMin }),
  });

export const makeRegisterSchema = (m: RegisterMessages) =>
  z
    .object({
      name: z.string().min(3, { message: m.nameMin }),
      email: z.string().trim().toLowerCase().email({ message: m.emailInvalid }),
      password: z.string().min(6, { message: m.passwordMin }),
      confirmPassword: z.string(),
    })
    .refine((data) => data.password === data.confirmPassword, {
      message: m.passwordsMismatch,
      path: ["confirmPassword"],
    });

export type LoginValues = z.infer<ReturnType<typeof makeLoginSchema>>;
export type RegisterValues = z.infer<ReturnType<typeof makeRegisterSchema>>;
