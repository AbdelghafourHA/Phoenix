import { z } from "zod";

// Limits shared with the dashboard form (frontend/lib/validations/product.ts)
export const MAX_PRODUCT_IMAGES = 10;
export const MAX_VARIANT_IMAGES = 5;
export const MAX_OPTIONS = 3;
export const MAX_OPTION_VALUES = 20;
export const MAX_VARIANTS = 100;
// Same limits as the CSV import (controllers/productImportController.ts)
export const MAX_PRICE = 1_000_000_000;
export const MAX_STOCK = 1_000_000;

// "Red", "red " and "RED" are the same text
const sameText = (value: string) => value.trim().toLowerCase();

const imageUrlSchema = z.string().trim().url("Invalid image URL").max(500);

// Schema for individual variants (e.g., Red Shirt Size M)
const variantSchema = z.object({
  sku: z
    .string()
    .trim()
    .min(1, "SKU is required")
    .max(64, "SKU must be at most 64 characters"),
  // Validates a key-value object like { color: "Red", size: "M" }
  attributes: z.record(z.string(), z.string().trim()),
  price: z
    .number()
    .positive("Price must be greater than 0")
    .max(MAX_PRICE, "Price is too high"),
  stock: z
    .number()
    .int("Stock must be a whole number")
    .min(0, "Stock cannot be negative")
    .max(MAX_STOCK, "Stock is too high"),
  // Edit only: the stock the seller SAW when the edit page opened
  stockBase: z.number().int().min(0).max(MAX_STOCK).optional(),
  images: z
    .array(imageUrlSchema)
    .max(
      MAX_VARIANT_IMAGES,
      `A variant can have at most ${MAX_VARIANT_IMAGES} images`
    )
    .optional(),
});

// Options define what variants exist (e.g., { name: "Color", values: ["Red", "Blue"] })
const optionSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Option name is required")
    .max(30, "Option name must be at most 30 characters"),
  values: z
    .array(
      z
        .string()
        .trim()
        .min(1)
        .max(30, "Option value must be at most 30 characters")
    )
    .min(1, "Every option needs at least one value")
    .max(
      MAX_OPTION_VALUES,
      `An option can have at most ${MAX_OPTION_VALUES} values`
    ),
});

const optionsSchema = z
  .array(optionSchema)
  .max(MAX_OPTIONS, `A product can have at most ${MAX_OPTIONS} options`);

const variantsSchema = z
  .array(variantSchema)
  .min(1, "At least one variant is required")
  .max(MAX_VARIANTS, `A product can have at most ${MAX_VARIANTS} variants`);

const imagesSchema = z
  .array(imageUrlSchema)
  .min(1, "At least one image is required")
  .max(
    MAX_PRODUCT_IMAGES,
    `A product can have at most ${MAX_PRODUCT_IMAGES} images`
  );

// Optional product video. Only the address is sent: the size and the length
// are read from Cloudinary when the product is saved.
//   create: absent or null = no video
//   update: absent = keep it, null = remove it, {url} = set it
const videoSchema = z.object({ url: z.string().trim().url().max(500) });

type OptionInput = z.infer<typeof optionSchema>;
type VariantInput = z.infer<typeof variantSchema>;

// The variants must be exactly what the options describe. The cart finds a
// variant by its SKU, so SKUs must also be unique inside the product.
//  - no options  -> exactly one variant, with no attributes
//  - options     -> one variant per combination, no more, no less
const checkOptionsAndVariants = (
  options: OptionInput[],
  variants: VariantInput[],
  ctx: z.RefinementCtx
) => {
  const issue = (path: (string | number)[], message: string) =>
    ctx.addIssue({ code: "custom", path, message });

  // 1. No repeated option names, no repeated values inside an option
  const optionNames = new Set<string>();
  options.forEach((option, i) => {
    const nameKey = sameText(option.name);
    if (optionNames.has(nameKey)) {
      issue(["options", i, "name"], `Option "${option.name}" is repeated`);
    }
    optionNames.add(nameKey);

    const values = new Set<string>();
    option.values.forEach((value, j) => {
      const valueKey = sameText(value);
      if (values.has(valueKey)) {
        issue(
          ["options", i, "values", j],
          `Value "${value}" is repeated in "${option.name}"`
        );
      }
      values.add(valueKey);
    });
  });

  // 2. Every SKU is unique inside the product
  const skus = new Set<string>();
  variants.forEach((variant, i) => {
    const skuKey = sameText(variant.sku);
    if (skus.has(skuKey)) {
      issue(
        ["variants", i, "sku"],
        `SKU "${variant.sku}" is used by more than one variant`
      );
    }
    skus.add(skuKey);
  });

  // 3. Simple product: one variant without attributes
  if (options.length === 0) {
    if (
      variants.length !== 1 ||
      Object.keys(variants[0].attributes).length > 0
    ) {
      issue(
        ["variants"],
        "A product without options must have exactly one variant with no attributes"
      );
    }
    return;
  }

  // 4. Product with options: one variant per combination
  const expectedCount = options.reduce(
    (count, option) => count * option.values.length,
    1
  );
  if (expectedCount > MAX_VARIANTS) {
    issue(
      ["options"],
      `These options make ${expectedCount} variants (the maximum is ${MAX_VARIANTS})`
    );
    return;
  }

  const combinations = new Set<string>();
  variants.forEach((variant, i) => {
    const matchesOptions =
      Object.keys(variant.attributes).length === options.length &&
      options.every((option) =>
        option.values.includes(variant.attributes[option.name])
      );

    if (!matchesOptions) {
      issue(
        ["variants", i, "attributes"],
        `Variant "${variant.sku}" does not match the product options`
      );
      return;
    }

    const combination = options
      .map((option) => sameText(variant.attributes[option.name]))
      .join("\u0000");
    if (combinations.has(combination)) {
      issue(
        ["variants", i, "attributes"],
        `Variant "${variant.sku}" repeats the options of another variant`
      );
    }
    combinations.add(combination);
  });

  if (variants.length !== expectedCount) {
    issue(
      ["variants"],
      `Expected ${expectedCount} variants (one for each combination of options), got ${variants.length}`
    );
  }
};

const objectIdSchema = z
  .string()
  .regex(/^[a-f\d]{24}$/i, "Invalid category ID");

// Brand: optional, trimmed, spaces collapsed ("  Nike   Air " -> "Nike Air").
// Sending "" on an update removes the brand.
const brandSchema = z
  .string()
  .trim()
  .max(60, "Brand must be at most 60 characters")
  .transform((value) => value.replace(/\s+/g, " "));

const audienceSchema = z.enum(["men", "women", "kids", "unisex"]);

// Arabic is required; French and English may be empty
const descriptionSchema = z.object({
  ar: z
    .string()
    .trim()
    .min(10, "Arabic description must be at least 10 characters")
    .max(5000),
  fr: z.string().trim().max(5000).optional(),
  en: z.string().trim().max(5000).optional(),
});

// The name in French and English (both optional, like the descriptions)
const nameTranslationsSchema = z.object({
  fr: z
    .string()
    .trim()
    .max(150, "Name must be at most 150 characters")
    .optional(),
  en: z
    .string()
    .trim()
    .max(150, "Name must be at most 150 characters")
    .optional(),
});

// Main Product Creation Schema
export const createProductSchema = z.object({
  body: z
    .object({
      name: z
        .string()
        .trim()
        .min(3, "Name must be at least 3 characters")
        .max(150, "Name must be at most 150 characters"),
      nameTranslations: nameTranslationsSchema.optional(),
      description: descriptionSchema,
      category: objectIdSchema,
      subCategory: objectIdSchema.nullable().optional(),
      audience: audienceSchema.nullable().optional(),
      brand: brandSchema.optional(),
      images: imagesSchema,
      video: videoSchema.nullable().optional(),
      basePrice: z
        .number()
        .positive("Base price must be greater than 0")
        .max(MAX_PRICE, "Price is too high"),
      // "out_of_stock" is computed from the variants' stock, it cannot be chosen
      status: z.enum(["active", "draft"]).optional(),
      options: optionsSchema.optional(),
      // Must have at least one variant (even if it's a simple product without options)
      variants: variantsSchema,
    })
    .superRefine((body, ctx) =>
      checkOptionsAndVariants(body.options ?? [], body.variants, ctx)
    ),
});

// Validation Schema for Updating a Product (All fields are optional)
export const updateProductSchema = z.object({
  body: z
    .object({
      name: z
        .string()
        .trim()
        .min(3, "Name must be at least 3 characters")
        .max(150, "Name must be at most 150 characters")
        .optional(),
      nameTranslations: nameTranslationsSchema.optional(),
      description: descriptionSchema.partial().optional(),
      category: objectIdSchema.optional(),
      subCategory: objectIdSchema.nullable().optional(),
      audience: audienceSchema.nullable().optional(),
      brand: brandSchema.optional(),
      images: imagesSchema.optional(),
      video: videoSchema.nullable().optional(),
      basePrice: z
        .number()
        .positive("Base price must be greater than 0")
        .max(MAX_PRICE, "Price is too high")
        .optional(),
      options: optionsSchema.optional(),
      variants: variantsSchema.optional(),
      // "out_of_stock" is computed from the variants' stock, it cannot be chosen
      status: z.enum(["active", "draft"]).optional(),
    })
    .superRefine((body, ctx) => {
      // Options and variants describe each other: they are checked (and saved) together
      const hasOptions = body.options !== undefined;
      const hasVariants = body.variants !== undefined;
      if (hasOptions !== hasVariants) {
        ctx.addIssue({
          code: "custom",
          path: [hasOptions ? "variants" : "options"],
          message: "options and variants must be sent together",
        });
        return;
      }
      if (body.options && body.variants) {
        checkOptionsAndVariants(body.options, body.variants, ctx);
      }
    }),
});

// Quick stock adjustment (PATCH /products/:id/stock).
// The seller sends how much to ADD (+) or REMOVE (-) for each variant, never the
// final number: the change is applied to the LIVE stock, so an order placed at
// the same moment is not overwritten.
export const MAX_STOCK_STEP = 100000;

export const adjustStockSchema = z.object({
  body: z
    .object({
      adjustments: z
        .array(
          z.object({
            sku: z
              .string()
              .trim()
              .min(1, "SKU is required")
              .max(64, "SKU must be at most 64 characters"),
            delta: z
              .number()
              .int("Stock must be a whole number")
              .min(-MAX_STOCK_STEP, "The stock change is too large")
              .max(MAX_STOCK_STEP, "The stock change is too large")
              .refine((value) => value !== 0, "The stock change cannot be 0"),
          })
        )
        .min(1, "Nothing to update")
        .max(
          MAX_VARIANTS,
          `You can update up to ${MAX_VARIANTS} variants at once`
        ),
    })
    .superRefine((body, ctx) => {
      const seen = new Set<string>();
      body.adjustments.forEach((adjustment, index) => {
        if (seen.has(adjustment.sku)) {
          ctx.addIssue({
            code: "custom",
            path: ["adjustments", index, "sku"],
            message: "Each variant can only appear once",
          });
        }
        seen.add(adjustment.sku);
      });
    }),
});

// Type inference for TypeScript
export type CreateProductInput = z.infer<typeof createProductSchema>["body"];
