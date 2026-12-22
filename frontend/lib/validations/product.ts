import { z } from "zod";

// Same limits as the backend (validators/productValidator.ts)
export const MAX_PRODUCT_IMAGES = 10;
export const MAX_VARIANT_IMAGES = 5;
export const MAX_VARIANTS = 100;

// Translates a message of the "Dashboard.productValidation" namespace
export type ValidationT = (
  key:
    | "sku"
    | "priceNegative"
    | "stockInteger"
    | "stockNegative"
    | "variantImages"
    | "name"
    | "nameTranslation"
    | "descriptionAr"
    | "category"
    | "brand"
    | "basePrice"
    | "imagesMin"
    | "imagesMax"
    | "optionName"
    | "variantsMin"
    | "variantsMax"
    | "variantPrice",
  values?: { max: number }
) => string;

// The messages come from the translations, so the schema is built per language
export const makeProductSchema = (t: ValidationT) => {
  const variantSchema = z.object({
    sku: z.string().trim().min(1, t("sku")),
    attributes: z.record(z.string(), z.string()), // e.g., { color: "Red" } or {} for a simple product
    price: z.number().min(0, t("priceNegative")),
    stock: z
      .number()
      .int(t("stockInteger"))
      .min(0, t("stockNegative")),
    images: z
      .array(z.string())
      .max(MAX_VARIANT_IMAGES, t("variantImages", { max: MAX_VARIANT_IMAGES }))
      .optional(),
  });

  return z
  .object({
    name: z.string().trim().min(3, t("name")),
    // The name in French and English: optional (an empty string = none)
    nameTranslations: z.object({
      fr: z.string().trim().max(150, t("nameTranslation")),
      en: z.string().trim().max(150, t("nameTranslation")),
    }),
    // Arabic is required; French and English are optional
    description: z.object({
      ar: z.string().trim().min(10, t("descriptionAr")),
      fr: z.string().trim(),
      en: z.string().trim(),
    }),
    category: z.string().min(1, t("category")),
    subCategory: z.string().nullable(),
    audience: z.enum(["men", "women", "kids", "unisex"]).nullable(),
    // Optional: an empty string means "no brand"
    brand: z.string().trim().max(60, t("brand")),
    basePrice: z.number().positive(t("basePrice")),
    images: z
      .array(z.string().url())
      .min(1, t("imagesMin"))
      .max(MAX_PRODUCT_IMAGES, t("imagesMax", { max: MAX_PRODUCT_IMAGES })),
    // One optional video (null = none). The server reads its size and length.
    video: z.object({ url: z.string().url() }).nullable(),
    // "out of stock" is automatic (all variants at 0 stock), so it is not a choice
    status: z.enum(["active", "draft"]),

    // Options are OPTIONAL: a simple product has none
    options: z.array(
      z.object({
        name: z.string().trim().min(1, t("optionName")),
        values: z.array(z.string().trim().min(1)),
      })
    ),
    variants: z
      .array(variantSchema)
      .min(1, t("variantsMin"))
      .max(MAX_VARIANTS, t("variantsMax", { max: MAX_VARIANTS })),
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
          message: t("variantPrice"),
        });
      }
    });
  });
};

export type ProductValues = z.infer<ReturnType<typeof makeProductSchema>>;
