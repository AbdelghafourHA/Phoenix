"use client";

import Image from "next/image";
import { useTranslations } from "next-intl";
import { Star, Store } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { sellerPath } from "@/lib/seller-url";

export interface SellerSummary {
  _id: string;
  name: string;
  image?: string;
  isFeatured: boolean;
  productCount: number;
  rating: number | null; // null = no reviews yet
  reviewCount: number;
}

export default function SellerCard({ seller }: { seller: SellerSummary }) {
  const t = useTranslations("Sellers.card");

  return (
    <Link
      href={sellerPath(seller)}
      className="group relative flex h-full flex-col items-center rounded-[22px] bg-card p-3.5 text-center shadow-card ring-1 ring-black/[0.04] transition-all duration-300 hover:-translate-y-1 hover:shadow-lift sm:rounded-3xl sm:p-6 motion-reduce:transition-none motion-reduce:hover:translate-y-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
    >
      {seller.isFeatured && (
        <span className="absolute top-2 end-2 sm:top-3 sm:end-3 inline-flex items-center gap-1 rounded-full bg-amber/10 px-2 py-0.5 sm:px-2.5 sm:py-1 text-[10px] sm:text-xs font-bold text-amber">
          <Star className="h-3.5 w-3.5 fill-amber" aria-hidden="true" />
          {t("featured")}
        </span>
      )}

      {/* Logo (first letter when there is no picture) */}
      <div
        className={`relative mb-3 ${
          seller.isFeatured ? "mt-5 sm:mt-0" : "mt-0"
        } h-14 w-14 sm:mb-4 sm:h-20 sm:w-20 shrink-0 overflow-hidden rounded-full ring-2 ring-secondary ring-offset-2 ring-offset-white transition-all group-hover:ring-primary`}
      >
        {seller.image ? (
          <Image
            src={seller.image}
            alt=""
            fill
            sizes="(max-width: 640px) 56px, 80px"
            className="object-cover"
          />
        ) : (
          <div
            aria-hidden="true"
            className="flex h-full w-full items-center justify-center bg-primary/10 text-2xl font-bold text-primary"
          >
            {seller.name.charAt(0).toUpperCase()}
          </div>
        )}
      </div>

      <h3 className="mb-2 sm:mb-3 line-clamp-1 text-sm sm:text-lg font-semibold text-foreground">
        {seller.name}
      </h3>

      <div className="mt-auto flex flex-col items-center gap-1.5 sm:gap-2 text-xs sm:text-sm text-muted-foreground">
        <span className="inline-flex items-center gap-1.5">
          <Store className="h-4 w-4" aria-hidden="true" />
          {t("products", { count: seller.productCount })}
        </span>

        {seller.rating !== null ? (
          <span
            className="inline-flex items-center gap-1 font-semibold text-foreground"
            aria-label={t("ratingLabel", {
              rating: seller.rating.toFixed(1),
              count: seller.reviewCount,
            })}
          >
            <Star
              className="h-4 w-4 fill-amber text-amber"
              aria-hidden="true"
            />
            {seller.rating.toFixed(1)}
            <span className="font-normal text-muted-foreground">
              ({seller.reviewCount})
            </span>
          </span>
        ) : (
          <span className="text-xs">{t("noRating")}</span>
        )}
      </div>
    </Link>
  );
}
