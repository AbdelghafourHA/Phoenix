import { z } from "zod";

// Same limits as the backend (validators/productValidator.ts)
export const MAX_PRODUCT_IMAGES = 5;
export const MAX_VARIANT_IMAGES = 5;
export const MAX_VARIANTS = 100;

const variantSchema = z.object({
  sku: z.string().trim().min(1, "رمز المنتج (SKU) مطلوب"),
  attributes: z.record(z.string(), z.string()), // e.g., { color: "Red" } or {} for a simple product
  price: z.number().min(0, "لا يمكن أن يكون السعر سالباً"),
  stock: z
    .number()
    .int("يجب أن يكون المخزون عدداً صحيحاً")
    .min(0, "لا يمكن أن يكون المخزون سالباً"),
  images: z
    .array(z.string())
    .max(MAX_VARIANT_IMAGES, `الحد الأقصى ${MAX_VARIANT_IMAGES} صور لكل نسخة`)
    .optional(),
});

export const productSchema = z
  .object({
    name: z.string().trim().min(3, "يجب أن يتكون الاسم من 3 أحرف على الأقل"),
    // Arabic is required; French and English are optional
    description: z.object({
      ar: z
        .string()
        .trim()
        .min(10, "يجب أن يتكون الوصف بالعربية من 10 أحرف على الأقل"),
      fr: z.string().trim(),
      en: z.string().trim(),
    }),
    category: z.string().min(1, "اختر التصنيف"),
    subCategory: z.string().nullable(),
    audience: z.enum(["men", "women", "kids", "unisex"]).nullable(),
    // Optional: an empty string means "no brand"
    brand: z
      .string()
      .trim()
      .max(60, "يجب ألا تتجاوز العلامة التجارية 60 حرفاً"),
    basePrice: z.number().positive("يجب أن يكون السعر الأساسي أكبر من 0"),
    images: z
      .array(z.string().url())
      .min(1, "أضف صورة واحدة على الأقل")
      .max(MAX_PRODUCT_IMAGES, `الحد الأقصى ${MAX_PRODUCT_IMAGES} صور`),
    // "out of stock" is automatic (all variants at 0 stock), so it is not a choice
    status: z.enum(["active", "draft"]),

    // Options are OPTIONAL: a simple product has none
    options: z.array(
      z.object({
        name: z.string().trim().min(1, "اسم الخيار مطلوب"),
        values: z.array(z.string().trim().min(1)),
      })
    ),
    variants: z
      .array(variantSchema)
      .min(1, "يجب وجود نسخة واحدة على الأقل")
      .max(MAX_VARIANTS, `الحد الأقصى ${MAX_VARIANTS} نسخة للمنتج`),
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
          message: "يجب أن يكون سعر كل نسخة أكبر من 0",
        });
      }
    });
  });

export type ProductValues = z.infer<typeof productSchema>;
