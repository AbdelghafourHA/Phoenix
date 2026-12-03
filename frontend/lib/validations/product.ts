import { z } from "zod";

// Same limits as the backend (validators/productValidator.ts)
export const MAX_PRODUCT_IMAGES = 5;
export const MAX_VARIANT_IMAGES = 5;
export const MAX_VARIANTS = 100;

const variantSchema = z.object({
  sku: z.string().trim().min(1, "SKU is required"),
  attributes: z.record(z.string(), z.string()), // e.g., { color: "Red" } or {} for a simple product
  price: z.number().min(0, "Price cannot be negative"),
  stock: z
    .number()
    .int("Stock must be a whole number")
    .min(0, "Stock cannot be negative"),
  images: z
    .array(z.string())
    .max(
      MAX_VARIANT_IMAGES,
      `A variant can have at most ${MAX_VARIANT_IMAGES} images`
    )
    .optional(),
});

export const productSchema = z
  .object({
    name: z.string().trim().min(3, "Name must be at least 3 characters"),
    // Arabic is required; French and English are optional
    description: z.object({
      ar: z
        .string()
        .trim()
        .min(10, "Arabic description must be at least 10 characters"),
      fr: z.string().trim(),
      en: z.string().trim(),
    }),
    category: z.string().min(1, "Category is required"),
    subCategory: z.string().nullable(),
    audience: z.enum(["men", "women", "kids", "unisex"]).nullable(),
    // Optional: an empty string means "no brand"
    brand: z.string().trim().max(60, "Brand must be at most 60 characters"),
    basePrice: z.number().positive("Base price must be greater than 0"),
    images: z
      .array(z.string().url())
      .min(1, "At least one image is required")
      .max(MAX_PRODUCT_IMAGES, `At most ${MAX_PRODUCT_IMAGES} images`),
    // "out of stock" is automatic (all variants at 0 stock), so it is not a choice
    status: z.enum(["active", "draft"]),

    // Options are OPTIONAL: a simple product has none
    options: z.array(
      z.object({
        name: z.string().trim().min(1, "Option name is required"),
        values: z.array(z.string().trim().min(1)),
      })
    ),
    variants: z
      .array(variantSchema)
      .min(1, "At least one variant is required")
      .max(MAX_VARIANTS, `A product can have at most ${MAX_VARIANTS} variants`),
  })
  .superRefine((data, ctx) => {
    // With options, every variant needs its own real price
    const hasOptions = data.options.some((o) => o.values.length > 0);
    if (!hasOptions) return;

    data.variants.forEach((variant, index) => {
      if (!(variant.price > 0)) {
        ctx.addIssue({
          code: "custom",
          path: ["variants", index, "price"],
          message: "Every variant price must be greater than 0",
        });
      }
    });
  });

export type ProductValues = z.infer<typeof productSchema>;
