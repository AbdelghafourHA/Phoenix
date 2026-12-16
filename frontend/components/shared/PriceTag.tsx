import { formatPrice, discountPercent } from "@/lib/format";
import { cn } from "@/lib/utils";

interface PriceTagProps {
  price: number;
  // Price after the discount; null/undefined means "no active discount"
  salePrice?: number | null;
  locale: string;
  size?: "sm" | "lg";
  // The product card shows the percentage on the image instead
  hideBadge?: boolean;
  className?: string;
}

// A normal price is plain ink; only a SALE price is flame coloured
const MAIN = {
  sm: "text-base sm:text-lg font-bold tabular-nums text-foreground",
  lg: "text-3xl sm:text-4xl font-bold tabular-nums text-foreground",
};

const SALE = {
  sm: "text-base sm:text-lg font-bold tabular-nums text-primary",
  lg: "text-3xl sm:text-4xl font-bold tabular-nums text-primary",
};

const OLD = {
  sm: "text-xs sm:text-sm text-muted-foreground tabular-nums",
  lg: "text-lg sm:text-xl text-muted-foreground tabular-nums",
};

const BADGE = {
  sm: "px-1.5 py-0.5 text-[10px] sm:text-xs",
  lg: "px-2.5 py-1 text-sm",
};

export default function PriceTag({
  price,
  salePrice,
  locale,
  size = "sm",
  hideBadge = false,
  className,
}: PriceTagProps) {
  const onSale = salePrice != null && salePrice < price;

  if (!onSale) {
    return (
      <span className={cn(MAIN[size], className)}>
        {formatPrice(price, locale)}
      </span>
    );
  }

  return (
    <span
      className={cn(
        "flex flex-wrap items-baseline gap-x-2 gap-y-0.5",
        className
      )}
    >
      <span className={SALE[size]}>{formatPrice(salePrice, locale)}</span>
      <del className={OLD[size]}>{formatPrice(price, locale)}</del>
      {!hideBadge && (
        // dir="ltr" keeps the minus sign on the left in Arabic
        <span
          dir="ltr"
          className={cn(
            "rounded-full bg-destructive font-bold text-white tabular-nums",
            BADGE[size]
          )}
        >
          -{discountPercent(price, salePrice)}%
        </span>
      )}
    </span>
  );
}
