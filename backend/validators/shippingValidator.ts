import { z } from "zod";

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
