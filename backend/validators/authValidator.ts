import { z } from "zod";
import { passwordProblem } from "../utils/password";

// "  Ali@Mail.com " and "ali@mail.com" are the SAME account. Phones often
// capitalize the first letter or add a space, so emails are cleaned first.
const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .email("Invalid email format");

// Validation Schema for Registration
export const registerSchema = z.object({
  body: z
    .object({
      name: z.string().min(3, "Name must be at least 3 characters").trim(),
      email: emailSchema,
      // Only its type is checked here; the rules (length, common passwords...)
      // are in utils/password.ts and applied just below
      password: z.string().max(200, "Password is too long"),
      image: z.string().url("Invalid image URL").optional().or(z.literal("")),
    })
    .superRefine((body, ctx) => {
      // (the field itself is reported above when it is missing or not text)
      if (typeof body.password !== "string") return;
      const problem = passwordProblem(body.password, {
        email: body.email,
        name: body.name,
      });
      if (problem) {
        ctx.addIssue({ code: "custom", message: problem, path: ["password"] });
      }
    }),
});

// Validation Schema for Login
export const loginSchema = z.object({
  body: z.object({
    email: emailSchema,
    password: z
      .string()
      .min(1, "Password is required")
      .max(200, "Password is too long"),
  }),
});

// Validation Schema for updating a seller (admin only).
// Every field is optional: send only what you want to change.
export const updateSellerSchema = z.object({
  body: z.object({
    name: z
      .string()
      .trim()
      .min(3, "Name must be at least 3 characters")
      .optional(),
    // lowercase so "Ali@x.com" is not mistaken for a different email
    email: z
      .string()
      .trim()
      .toLowerCase()
      .email("Invalid email format")
      .optional(),
    image: z.string().url("Invalid image URL").optional().or(z.literal("")),
    password: z
      .string()
      .max(200, "Password is too long")
      .superRefine((value, ctx) => {
        const problem = passwordProblem(value);
        if (problem) ctx.addIssue({ code: "custom", message: problem });
      })
      .optional(),
  }),
});

// A seller editing HIS OWN profile (name, logo, password). The email cannot be
// changed here (it is the login), and unknown fields are dropped.
// To change the password both fields are required: the current one proves it is really him.
export const updateMyProfileSchema = z.object({
  body: z
    .object({
      name: z
        .string()
        .trim()
        .min(3, "Name must be at least 3 characters")
        .max(60, "Name must be at most 60 characters")
        .optional(),
      image: z.string().url("Invalid image URL").or(z.literal("")).optional(),
      currentPassword: z.string().min(1).max(128).optional(),
      // The rules are checked in the controller (it knows the user's email)
      newPassword: z.string().max(200, "Password is too long").optional(),
    })
    .refine(
      (body) => Boolean(body.currentPassword) === Boolean(body.newPassword),
      {
        message:
          "Send both currentPassword and newPassword to change the password",
        path: ["newPassword"],
      }
    ),
});

// PATCH /auth/sellers/:id/active and /auth/customers/:id/active (admin only)
export const setActiveSchema = z.object({
  body: z.object({
    isActive: z.boolean(),
  }),
});

// POST /auth/forgot-password
export const forgotPasswordSchema = z.object({
  body: z.object({ email: emailSchema }),
});

// One-time links: the secret is 43 characters of base64url
const linkToken = z
  .string()
  .trim()
  .regex(/^[A-Za-z0-9_-]{20,100}$/, "Invalid or expired link");

// POST /auth/reset-password
export const resetPasswordSchema = z.object({
  body: z.object({
    token: linkToken,
    password: z.string().max(200, "Password is too long"),
  }),
});

// POST /auth/verify-email
export const verifyEmailSchema = z.object({
  body: z.object({ token: linkToken }),
});
