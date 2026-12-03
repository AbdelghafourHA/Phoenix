import { z } from "zod";

// Limit shared with the frontend (frontend/lib/cart.ts)
export const MAX_CART_LINES = 50;

const productIdSchema = z
  .string()
  .regex(/^[a-f\d]{24}$/i, "Invalid product ID");

// POST /cart/check
// The server only needs WHICH items to look up (product + SKU).
// The quantity stays in the browser: prices and stock do not depend on it.
export const checkCartSchema = z.object({
  body: z.object({
    items: z
      .array(
        z.object({
          productId: productIdSchema,
          sku: z
            .string()
            .trim()
            .min(1, "SKU is required")
            .max(64, "SKU must be at most 64 characters"),
        })
      )
      .min(1, "The cart is empty")
      .max(MAX_CART_LINES, `A cart can have at most ${MAX_CART_LINES} items`),
  }),
});
