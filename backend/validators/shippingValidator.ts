import { z } from "zod";
import { DELIVERY_TYPES } from "../models/Order";
import { MAX_ORDER_LINES } from "./orderValidator";

// Prices are whole dinars
const priceSchema = z
  .number("Price must be a number")
  .int("Price must be a whole number")
  .min(0, "Price cannot be negative")
  .max(1000000, "Price is too high");

// PUT /shipping/admin/wilayas
// The admin sends the rows he changed (or all of them) in ONE request.
export const MAX_WILAYAS_PER_REQUEST = 100;

export const updateWilayasSchema = z.object({
  body: z.object({
    wilayas: z
      .array(
        z.object({
          wilayaCode: z.number().int().min(1).max(99),
          officePrice: priceSchema,
          homePrice: priceSchema,
          isActive: z.boolean(),
        })
      )
      .min(1, "Nothing to save")
      .max(
        MAX_WILAYAS_PER_REQUEST,
        `At most ${MAX_WILAYAS_PER_REQUEST} wilayas per request`
      )
      .refine(
        (rows) =>
          new Set(rows.map((row) => row.wilayaCode)).size === rows.length,
        { message: "Duplicate wilaya codes are not allowed" }
      ),
  }),
});

// ---------------------------------------------------------------------------
// PUT /shipping/seller  (and PUT /shipping/admin/sellers/:id)
// The WHOLE coverage of one seller, replaced in one request. The body is kept
// small on purpose (the API reads at most 100 KB): rules equal to the default
// are not sent, and an empty price is simply left out.
// ---------------------------------------------------------------------------
const optionalPrice = priceSchema.nullish().transform((value) => value ?? null);

const communeRuleSchema = z.object({
  communeId: z.number().int().min(0),
  enabled: z.boolean(),
  homePrice: optionalPrice,
});

const wilayaRuleSchema = z.object({
  wilayaCode: z.number().int().min(1).max(99),
  enabled: z.boolean().nullish().transform((value) => value ?? null),
  homePrice: optionalPrice,
  communes: z
    .array(communeRuleSchema)
    .max(1000, "Too many communes")
    .default([])
    .refine(
      (rows) =>
        new Set(rows.map((row) => row.communeId)).size === rows.length,
      { message: "Duplicate communes are not allowed" }
    ),
});

export const updateSellerDeliverySchema = z.object({
  body: z.object({
    defaultEnabled: z.boolean(),
    officeEnabled: z.boolean(),
    coverage: z
      .array(wilayaRuleSchema)
      .max(99, "Too many wilayas")
      .default([])
      .refine(
        (rows) =>
          new Set(rows.map((row) => row.wilayaCode)).size === rows.length,
        { message: "Duplicate wilaya codes are not allowed" }
      ),
  }),
});

// ---------------------------------------------------------------------------
// POST /shipping/quote
// "Can the sellers of these cart lines deliver HERE, and for how much?"
// ---------------------------------------------------------------------------
export const quoteDeliverySchema = z.object({
  body: z.object({
    items: z
      .array(
        z.object({
          productId: z
            .string()
            .regex(/^[a-f\d]{24}$/i, "Invalid ID")
            .transform((value) => value.toLowerCase()),
          sku: z.string().trim().min(1).max(64),
        })
      )
      .min(1, "The cart is empty")
      .max(MAX_ORDER_LINES, `At most ${MAX_ORDER_LINES} items`),
    wilayaCode: z.number().int().min(1).max(99),
    communeId: z.number().int().min(0),
    type: z.enum(DELIVERY_TYPES),
  }),
});
