import { z } from "zod";

const nameSchema = z.object({
  ar: z.string().trim().min(2, "Arabic name is required").max(60),
  fr: z.string().trim().min(2, "French name is required").max(60),
  en: z.string().trim().min(2, "English name is required").max(60),
});

const slugSchema = z
  .string()
  .trim()
  .toLowerCase()
  .max(80)
  .regex(
    /^[a-z0-9]+(?:-[a-z0-9]+)*$/,
    "Slug: only lowercase letters, numbers and hyphens"
  );

// null = main category, an id = sub-category
const parentSchema = z
  .string()
  .regex(/^[a-f\d]{24}$/i, "Invalid parent ID")
  .nullable();

const orderSchema = z.number().int().min(0).max(9999);

export const createCategorySchema = z.object({
  body: z.object({
    name: nameSchema,
    slug: slugSchema.optional(), // if missing, it is built from the English name
    parent: parentSchema.optional(),
    order: orderSchema.optional(),
    isActive: z.boolean().optional(),
  }),
});

// Every field is optional: send only what you want to change
export const updateCategorySchema = z.object({
  body: z.object({
    name: nameSchema.optional(),
    slug: slugSchema.optional(),
    parent: parentSchema.optional(),
    order: orderSchema.optional(),
    isActive: z.boolean().optional(),
  }),
});
