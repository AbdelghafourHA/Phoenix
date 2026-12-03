"use client";

import { useCallback } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { useRouter } from "@/i18n/navigation";
import { MAX_CART_LINES, MAX_LINE_QUANTITY } from "@/lib/cart";
import { useCartStore, type AddToCartResult } from "@/store/cartStore";

interface AddToCartInput {
  productId: string;
  sku: string;
  quantity: number;
  // Current stock of this variant: the cart never holds more than this
  stock: number;
}

// ONE way to add to the cart for the product card AND the product page:
// it updates the cart and tells the buyer what happened.
export function useAddToCart() {
  const t = useTranslations("Cart");
  const router = useRouter();
  const addItem = useCartStore((state) => state.addItem);

  return useCallback(
    ({ productId, sku, quantity, stock }: AddToCartInput): AddToCartResult => {
      const result = addItem({
        productId,
        sku,
        quantity,
        maxQuantity: stock,
      });
      const max = Math.min(Math.floor(stock), MAX_LINE_QUANTITY);

      // The same toast id replaces the previous message instead of stacking
      if (result === "cart_full") {
        toast.error(t("cartFull", { max: MAX_CART_LINES }), {
          id: "cart-feedback",
        });
      } else if (result === "at_limit") {
        toast.warning(t("atLimit", { count: max }), { id: "cart-feedback" });
      } else {
        toast.success(
          result === "limited" ? t("addedLimited", { count: max }) : t("added"),
          {
            id: "cart-feedback",
            action: {
              label: t("viewCart"),
              onClick: () => router.push("/cart"),
            },
          }
        );
      }

      return result;
    },
    [addItem, router, t]
  );
}
