import { z } from "zod";

const text = (max: number) => z.string().trim().max(max);

// What the seller's form sends to the AI writer
export const productTextSchema = z.object({
  body: z.object({
    name: z
      .string()
      .trim()
      .min(3, "Product name must be at least 3 characters")
      .max(150, "Product name must be at most 150 characters"),
    description: text(3000).optional(), // the seller's rough Arabic text
    category: text(100).optional(),
    subCategory: text(100).optional(),
    brand: text(60).optional(),
    audience: z.enum(["men", "women", "kids", "unisex"]).nullable().optional(),
    options: z.array(text(120)).max(10).optional(), // e.g. "اللون: أحمر، أزرق"
    notes: text(500).optional(),
  }),
});

// What we require from Gemini's answer (we never trust it blindly)
export const productTextAnswerSchema = z.object({
  name: z.string().trim().min(3),
  description: z.object({
    ar: z.string().trim().min(10).max(5000),
    fr: z.string().trim().max(5000),
    en: z.string().trim().max(5000),
  }),
  categoryNumber: z.number().int().nullable().optional(),
});
