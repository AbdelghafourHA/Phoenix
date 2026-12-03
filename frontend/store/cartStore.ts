import { create } from "zustand";
import { persist } from "zustand/middleware";
import {
  MAX_CART_LINES,
  MAX_LINE_QUANTITY,
  sanitizeCartItems,
  type CartItem,
} from "@/lib/cart";

// What happened when the buyer tried to add something:
//  - "added"       : done, the whole quantity was added
//  - "limited"     : done, but only up to the available stock
//  - "at_limit"    : nothing added, the cart already holds all the stock
//  - "cart_full"   : nothing added, too many different items in the cart
export type AddToCartResult = "added" | "limited" | "at_limit" | "cart_full";

interface AddItemInput {
  productId: string;
  sku: string;
  quantity: number;
  // The most the buyer can have of this variant (its stock)
  maxQuantity: number;
}

interface CartState {
  items: CartItem[];
  addItem: (input: AddItemInput) => AddToCartResult;
  setQuantity: (productId: string, sku: string, quantity: number) => void;
  removeItem: (productId: string, sku: string) => void;
  // Removes several lines at once (e.g. everything that is unavailable)
  removeItems: (lines: { productId: string; sku: string }[]) => void;
  // Subtract the quantities that were actually purchased. This preserves
  // products and extra quantities added in another tab during checkout.
  removePurchasedItems: (lines: CartItem[]) => void;
  clear: () => void;
}

const sameLine = (item: CartItem, productId: string, sku: string) =>
  item.productId === productId.toLowerCase() && item.sku === sku;

export const useCartStore = create<CartState>()(
  persist(
    (set, get) => ({
      items: [],

      addItem: ({ productId, sku, quantity, maxQuantity }) => {
        const limit = Math.min(Math.floor(maxQuantity), MAX_LINE_QUANTITY);
        const wanted = Math.floor(quantity);
        if (!(limit >= 1) || !(wanted >= 1)) return "at_limit";

        const { items } = get();
        const existing = items.find((item) => sameLine(item, productId, sku));
        const current = existing?.quantity ?? 0;

        if (current >= limit) return "at_limit";
        if (!existing && items.length >= MAX_CART_LINES) return "cart_full";

        const next = Math.min(current + wanted, limit);

        set({
          items: existing
            ? items.map((item) =>
                item === existing ? { ...item, quantity: next } : item
              )
            : [
                ...items,
                { productId: productId.toLowerCase(), sku, quantity: next },
              ],
        });

        return current + wanted > limit ? "limited" : "added";
      },

      setQuantity: (productId, sku, quantity) => {
        const next = Math.min(
          Math.max(1, Math.floor(quantity) || 1),
          MAX_LINE_QUANTITY
        );
        set((state) => ({
          items: state.items.map((item) =>
            sameLine(item, productId, sku) ? { ...item, quantity: next } : item
          ),
        }));
      },

      removeItem: (productId, sku) =>
        set((state) => ({
          items: state.items.filter((item) => !sameLine(item, productId, sku)),
        })),

      removeItems: (lines) =>
        set((state) => ({
          items: state.items.filter(
            (item) =>
              !lines.some((line) => sameLine(item, line.productId, line.sku))
          ),
        })),

      removePurchasedItems: (lines) =>
        set((state) => ({
          items: state.items.flatMap((current) => {
            const purchased = lines.find((line) =>
              sameLine(current, line.productId, line.sku)
            );

            if (!purchased) return [current];

            const remaining = current.quantity - purchased.quantity;
            return remaining > 0 ? [{ ...current, quantity: remaining }] : [];
          }),
        })),

      clear: () => set({ items: [] }),
    }),
    {
      name: "cart-storage",
      version: 1,
      // Only the lines are saved (never the functions)
      partialize: (state) => ({ items: state.items }),
      // Whatever the browser storage holds is checked before it is trusted
      merge: (persisted, current) => ({
        ...current,
        items: sanitizeCartItems(
          (persisted as { items?: unknown } | undefined)?.items
        ),
      }),
    }
  )
);

// If another tab changes the cart, this tab follows (same idea as authStore)
if (typeof window !== "undefined") {
  window.addEventListener("storage", (e) => {
    if (e.key === "cart-storage") useCartStore.persist.rehydrate();
  });
}
