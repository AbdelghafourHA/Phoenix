"use client";

import Image from "next/image";
import { useTranslations, useLocale } from "next-intl";
import { ShoppingCart, SlidersHorizontal, Star, PackageX } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import PriceTag from "@/components/shared/PriceTag";
import { useAddToCart } from "@/hooks/use-add-to-cart";
import { discountPercent } from "@/lib/format";
import { productPath } from "@/lib/product-url";
import { productName } from "@/lib/product-name";
import { cn } from "@/lib/utils";
import type { Audience } from "@/lib/categories";

// Interface matches the backend Product model
export interface Product {
  _id: string;
  name: string;
  // The French / English names (empty = none)
  nameTranslations?: { fr?: string; en?: string };
  basePrice: number;
  // Sent by the backend: null when there is no active discount
  discountedPrice?: number | null;
  images: string[];
  ratings: number;
  numReviews?: number;
  category: string;
  audience?: Audience | null;
  brand?: string;
  isFeatured?: boolean;
  // Sent by the backend: true during the first days after creation
  isNew?: boolean;
  status?: "active" | "draft" | "out_of_stock";
  // Sent by the backend for a product WITHOUT options (it has exactly one
  // variant): the card can add it to the cart directly. null or missing = the
  // buyer must choose the options on the product page.
  quickAdd?: { sku: string; stock: number } | null;
  sellerId?: {
    _id: string;
    name: string;
  };
}

export default function ProductCard({ product }: { product: Product }) {
  const t = useTranslations("ProductCard");
  const tAudience = useTranslations("Products.audience");
  const locale = useLocale();
  const addToCart = useAddToCart();

  const quickAdd = product.quickAdd ?? null;
  const imageUrl = product.images?.[0] || "";
  const sellerName = product.sellerId?.name || t("defaultSeller");
  const rating = Math.round((product.ratings || 0) * 10) / 10;
  const reviews = product.numReviews ?? 0;
  const soldOut =
    product.status === "out_of_stock" ||
    (quickAdd !== null && quickAdd.stock <= 0);

  // discountPercent returns 0 when there is no real discount
  const percent =
    product.discountedPrice != null
      ? discountPercent(product.basePrice, product.discountedPrice)
      : 0;

  // One highlight pill at most: "featured" wins over "new"
  const highlight = product.isFeatured
    ? "featured"
    : product.isNew
    ? "new"
    : null;

  return (
    <div className="group relative flex h-full flex-col overflow-hidden rounded-xl sm:rounded-2xl border border-border bg-card transition-all duration-300 hover:-translate-y-0.5 hover:border-primary/30 hover:shadow-lg motion-reduce:transition-none motion-reduce:hover:translate-y-0">
      {/* Image area */}
      <div className="relative aspect-square overflow-hidden bg-secondary">
        {/* Decorative link: the title link below is the one screen readers use */}
        <Link
          href={productPath(product)}
          tabIndex={-1}
          aria-hidden="true"
          className="relative block h-full w-full"
        >
          {imageUrl ? (
            <Image
              src={imageUrl}
              alt=""
              fill
              className={cn(
                "object-cover transition-transform duration-500 ease-out group-hover:scale-105 motion-reduce:transition-none motion-reduce:group-hover:scale-100",
                soldOut && "opacity-60"
              )}
              sizes="(max-width: 768px) 50vw, (max-width: 1024px) 33vw, (max-width: 1280px) 25vw, 20vw"
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center">
              <PackageX className="h-10 w-10 sm:h-12 sm:w-12 text-muted-foreground" />
            </div>
          )}
        </Link>

        {soldOut && (
          <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center">
            <span className="rounded-full bg-foreground/85 px-4 py-1.5 text-xs font-bold text-background shadow-md">
              {t("soldOut")}
            </span>
          </div>
        )}

        {/* Discount: a tag glued to the corner. dir="ltr" only on the text,
            so the corner and its rounded edge still follow the page direction */}
        {percent > 0 && (
          <span className="absolute start-0 top-0 rounded-ee-xl bg-accent px-2 py-1 text-[11px] font-extrabold leading-none text-white shadow-sm sm:px-3 sm:py-1.5 sm:text-sm">
            <span dir="ltr" aria-hidden="true" className="block tabular-nums">
              -{percent}%
            </span>
            <span className="sr-only">{t("discountOff", { percent })}</span>
          </span>
        )}

        {/* Featured / new */}
        {highlight && (
          <span
            className={cn(
              "absolute end-1.5 top-1.5 rounded-full px-2 py-0.5 text-[10px] font-bold leading-none shadow-sm sm:end-2 sm:top-2 sm:px-2.5 sm:py-1 sm:text-[11px]",
              highlight === "featured"
                ? "bg-amber text-foreground"
                : "bg-foreground text-background"
            )}
          >
            {highlight === "featured" ? t("featured") : t("new")}
          </span>
        )}

        {/* Audience */}
        {product.audience && (
          <span className="absolute bottom-2 start-2 hidden rounded-full bg-white/90 px-2.5 py-1 sm:inline-block text-[11px] font-semibold leading-none text-foreground shadow-sm backdrop-blur-sm">
            {tAudience(product.audience)}
          </span>
        )}

        {/* Add to Cart: a SIBLING of the link, not inside it */}
        {!soldOut && (
          <div className="absolute bottom-1.5 end-1.5 sm:bottom-2 sm:end-2 translate-y-0 opacity-100 transition-all duration-300 md:translate-y-2 md:opacity-0 md:group-hover:translate-y-0 md:group-hover:opacity-100 md:group-focus-within:translate-y-0 md:group-focus-within:opacity-100">
            {quickAdd ? (
              <Button
                type="button"
                size="icon"
                aria-label={t("addToCart")}
                onClick={() =>
                  addToCart({
                    productId: product._id,
                    sku: quickAdd.sku,
                    quantity: 1,
                    stock: quickAdd.stock,
                  })
                }
                className="h-9 w-9 sm:h-10 sm:w-10 rounded-full bg-primary text-white shadow-md hover:bg-primary/90"
              >
                <ShoppingCart className="h-4 w-4 sm:h-5 sm:w-5" />
              </Button>
            ) : (
              // A product with options: the buyer chooses the variant on its page
              <Link
                href={productPath(product)}
                aria-label={t("chooseOptions")}
                title={t("chooseOptions")}
                className={cn(
                  buttonVariants({ size: "icon" }),
                  "h-9 w-9 sm:h-10 sm:w-10 rounded-full bg-primary text-white shadow-md hover:bg-primary/90"
                )}
              >
                <SlidersHorizontal className="h-4 w-4 sm:h-5 sm:w-5" />
              </Link>
            )}
          </div>
        )}
      </div>

      {/* Details */}
      <div className="flex flex-1 flex-col gap-1 p-2.5 sm:gap-1.5 sm:p-4">
        <div className="flex items-center justify-between gap-2">
          <span className="truncate text-[11px] sm:text-xs text-muted-foreground">
            {product.brand || sellerName}
          </span>

          {rating > 0 && (
            <span
              className="flex shrink-0 items-center gap-1 text-xs text-muted-foreground"
              aria-label={t("ratingLabel", { rating })}
            >
              <Star
                className="h-3.5 w-3.5 fill-amber text-amber"
                aria-hidden="true"
              />
              <span className="font-semibold tabular-nums text-foreground">
                {rating}
              </span>
              {reviews > 0 && (
                <span className="hidden tabular-nums sm:inline">
                  ({reviews})
                </span>
              )}
            </span>
          )}
        </div>

        <Link href={productPath(product)}>
          <h3 className="line-clamp-2 min-h-[2.3rem] text-[13px] sm:min-h-[2.5rem] sm:text-base font-semibold leading-snug text-foreground transition-colors hover:text-primary">
            {productName(product, locale)}
          </h3>
        </Link>

        <div className="mt-auto pt-1">
          <PriceTag
            price={product.basePrice}
            salePrice={product.discountedPrice}
            locale={locale}
            hideBadge
          />
        </div>
      </div>
    </div>
  );
}
