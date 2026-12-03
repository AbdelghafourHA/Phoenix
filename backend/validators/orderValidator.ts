import { z } from "zod";
import { DELIVERY_TYPES } from "../models/Order";
import { ORDER_STATUSES } from "../utils/orderStatus";

// Same limits as the cart (validators/cartValidator.ts, frontend/lib/cart.ts)
export const MAX_ORDER_LINES = 50;
export const MAX_LINE_QUANTITY = 99;

const objectIdSchema = z
  .string()
  .regex(/^[a-f\d]{24}$/i, "Invalid ID")
  .transform((value) => value.toLowerCase());

const productIdSchema = objectIdSchema;

// "0551 23-45-67", "+213551234567" and "00213551234567" are the SAME number.
// Stored as plain digits starting with 0.
const phoneSchema = z
  .string()
  .trim()
  .transform((value) =>
    value.replace(/[\s.\-()]/g, "").replace(/^(\+213|00213)/, "0")
  )
  .refine(
    (value) => /^0[567]\d{8}$/.test(value) || /^0[234]\d{7}$/.test(value),
    { message: "Invalid phone number" }
  );

const deliverySchema = z
  .object({
    fullName: z
      .string()
      .trim()
      .min(3, "Full name must be at least 3 characters")
      .max(80, "Full name must be at most 80 characters"),
    phone: phoneSchema,
    wilayaCode: z.number().int().min(1).max(99),
    communeId: z.number().int().min(0),
    type: z.enum(DELIVERY_TYPES),
    address: z
      .string()
      .trim()
      .max(200, "Address must be at most 200 characters")
      .default(""),
    note: z
      .string()
      .trim()
      .max(300, "Note must be at most 300 characters")
      .default(""),
  })
  .refine(
    (delivery) => delivery.type !== "home" || delivery.address.length >= 5,
    {
      message: "Address is required for home delivery",
      path: ["address"],
    }
  );

// POST /orders
// The customer sends WHAT they want and WHERE.
// Prices are calculated by the server.
export const createOrderSchema = z.object({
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
          expectedUnitPrice: z.number().finite().min(0),

          quantity: z
            .number()
            .int("Quantity must be a whole number")
            .min(1, "Quantity must be at least 1")
            .max(MAX_LINE_QUANTITY, `At most ${MAX_LINE_QUANTITY} per item`),
        })
      )
      .min(1, "The cart is empty")
      .max(MAX_ORDER_LINES, `At most ${MAX_ORDER_LINES} different items`),

    expectedDeliveryFee: z.number().int().min(0),
    checkoutKey: z.string().uuid(),

    delivery: deliverySchema,
    // Online payment comes later.
    paymentMethod: z.literal("cod"),
  }),
});

// PATCH /orders/:id/status
// Customers only need to send status: "cancelled".
// Sellers and admins must also identify the seller group they are updating.
export const updateOrderStatusSchema = z.object({
  body: z.object({
    status: z.enum(ORDER_STATUSES),
    sellerGroupId: objectIdSchema.optional(),
  }),
});

export const updatePaymentStatusSchema = z.object({
  body: z.object({
    status: z.literal("paid"),
  }),
});
