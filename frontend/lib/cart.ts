import { apiClient } from "@/lib/api-client";

// ---------------------------------------------------------------------------
// Cart rules shared by the store, the cart page and the "add to cart" buttons.
// The cart lives in the browser and keeps ONLY what the buyer chose:
// product + SKU + quantity. Names, images, prices and stock always come from
// the server (POST /cart/check), so they can never be out of date.
// ---------------------------------------------------------------------------

// Same limit as the backend (backend/validators/cartValidator.ts)
export const MAX_CART_LINES = 50;
// Same limit as the SKU of a variant (backend/validators/productValidator.ts)
export const MAX_SKU_LENGTH = 64;
// One line never holds more than this, even for a product with a huge stock
export const MAX_LINE_QUANTITY = 99;
// "Only N left" is shown from this stock down (same idea as the seller dashboard)
export const LOW_STOCK_NOTICE = 5;

export interface CartItem {
  productId: string;
  sku: string;
  quantity: number;
}

const OBJECT_ID = /^[a-f\d]{24}$/i;

// One line = one product + one variant (SKU)
export const cartKey = (productId: string, sku: string): string =>
  `${productId.toLowerCase()}:${sku}`;

// What the browser storage gives back can be old, edited or corrupted.
// Keep only valid lines: no duplicates, whole quantities, never more than the limits.
export const sanitizeCartItems = (value: unknown): CartItem[] => {
  if (!Array.isArray(value)) return [];

  const seen = new Set<string>();
  const items: CartItem[] = [];

  for (const raw of value) {
    if (items.length >= MAX_CART_LINES) break;
    if (!raw || typeof raw !== "object") continue;

    const { productId, sku, quantity } = raw as Record<string, unknown>;
    if (typeof productId !== "string" || !OBJECT_ID.test(productId)) continue;
    if (typeof sku !== "string") continue;

    const cleanSku = sku.trim();
    if (!cleanSku || cleanSku.length > MAX_SKU_LENGTH) continue;

    const amount = Number(quantity);
    if (!Number.isInteger(amount) || amount < 1) continue;

    const key = cartKey(productId, cleanSku);
    if (seen.has(key)) continue;
    seen.add(key);

    items.push({
      productId: productId.toLowerCase(),
      sku: cleanSku,
      quantity: Math.min(amount, MAX_LINE_QUANTITY),
    });
  }

  return items;
};

// ---------------------------------------------------------------------------
// POST /cart/check: the CURRENT truth about each line (same order as sent)
//  - "ok"           : buyable, with its current price and stock
//  - "out_of_stock" : the product exists but this variant has no stock left
//  - "removed"      : gone (deleted, draft, variant deleted, seller deleted)
// ---------------------------------------------------------------------------
export type CartCheckLine =
  | {
      status: "removed";
      productId: string;
      sku: string;
    }
  | {
      status: "ok" | "out_of_stock";
      productId: string;
      sku: string;
      name: string;
      // The French / English names (empty = none): see lib/product-name.ts
      nameTranslations?: { fr?: string; en?: string };
      image: string | null;
      attributes: Record<string, string>;
      // Price of ONE unit before the discount, and what it really costs now
      originalPrice: number;
      unitPrice: number;
      stock: number;
      seller: { _id: string; name: string };
    };

export const fetchCartCheck = async (
  items: { productId: string; sku: string }[]
): Promise<CartCheckLine[]> => {
  const response = await apiClient("/cart/check", {
    method: "POST",
    body: JSON.stringify({ items }),
  });

  const lines = response?.data?.items;
  return Array.isArray(lines) ? lines : [];
};
