import { z } from "zod";

// "  Ali@Mail.com " and "ali@mail.com" are the SAME account. Phones often
// capitalize the first letter or add a space, so emails are cleaned first.
const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .email("Invalid email format");

// Validation Schema for Registration
export const registerSchema = z.object({
  body: z.object({
    name: z.string().min(3, "Name must be at least 3 characters").trim(),
    email: emailSchema,
    password: z
      .string()
      .min(6, "Password must be at least 6 characters")
      .max(128, "Password must be at most 128 characters"),
    image: z.string().url("Invalid image URL").optional().or(z.literal("")),
  }),
});

// Validation Schema for Login
export const loginSchema = z.object({
  body: z.object({
    email: emailSchema,
    password: z.string().min(1, "Password is required"),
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
      .min(6, "Password must be at least 6 characters")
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
      newPassword: z
        .string()
        .min(6, "Password must be at least 6 characters")
        .max(128, "Password must be at most 128 characters")
        .optional(),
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
