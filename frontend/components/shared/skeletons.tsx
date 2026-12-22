import { Skeleton } from "@/components/ui/skeleton";
import { PRODUCT_GRID_CLASS } from "@/components/shared/ProductGrid";
import { cn } from "@/lib/utils";

// Grey "shapes" shown while a page is being prepared. They have the SAME size
// and position as the real content, so when the page arrives nothing jumps.
//
// Used by the loading.tsx files (which sit inside the layout, so the header and
// the footer stay on screen) and by the Suspense fallbacks of the list pages.
// Server components only: no "use client", nothing to download.

const BLOCK = "bg-secondary/70";

// The grid used by app/.../products/ProductsContent.tsx
export const SHOP_GRID_CLASS =
  "grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 md:gap-5 lg:grid-cols-4 xl:grid-cols-5";

// The wrapper tells screen readers that the page is loading
function Shell({
  label,
  className,
  children,
}: {
  label?: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div
      role="status"
      aria-busy="true"
      aria-live="polite"
      className={className}
    >
      {label ? <span className="sr-only">{label}</span> : null}
      {children}
    </div>
  );
}

// ---------------------------------------------------------------------------
// One product card (same box as components/shared/ProductCard.tsx)
// ---------------------------------------------------------------------------
export function ProductCardSkeleton() {
  return (
    <div
      aria-hidden="true"
      className="flex h-full flex-col overflow-hidden rounded-[22px] bg-card p-1.5 shadow-card ring-1 ring-black/[0.04] sm:rounded-3xl sm:p-2"
    >
      <Skeleton
        className={cn(
          "aspect-square rounded-[17px] sm:rounded-[22px]",
          BLOCK,
        )}
      />
      <div className="flex flex-col gap-2 px-2 pb-2 pt-2.5 sm:gap-2.5 sm:px-3 sm:pb-3 sm:pt-3.5">
        <Skeleton className={cn("h-3 w-1/3 rounded-full", BLOCK)} />
        <Skeleton className={cn("h-4 w-11/12 rounded-full", BLOCK)} />
        <Skeleton className={cn("h-4 w-2/5 rounded-full", BLOCK)} />
      </div>
    </div>
  );
}

export function ProductGridSkeleton({
  count = 10,
  className = PRODUCT_GRID_CLASS,
}: {
  count?: number;
  // The grid of the shop page has slightly different gaps than the other lists
  className?: string;
}) {
  return (
    <div aria-hidden="true" className={className}>
      {Array.from({ length: count }, (_, i) => (
        <ProductCardSkeleton key={i} />
      ))}
    </div>
  );
}

function SectionHeaderSkeleton() {
  return (
    <div aria-hidden="true" className="mb-5 flex items-end justify-between gap-4">
      <div className="flex flex-col gap-2">
        <Skeleton className={cn("h-7 w-44 sm:h-8 sm:w-56", BLOCK)} />
        <Skeleton className={cn("h-4 w-56 max-w-full sm:w-72", BLOCK)} />
      </div>
      <Skeleton className={cn("hidden h-5 w-20 sm:block", BLOCK)} />
    </div>
  );
}

// ---------------------------------------------------------------------------
// Home page: slider, category row, two product sections
// ---------------------------------------------------------------------------
export function HomeSkeleton({ label }: { label?: string }) {
  return (
    <Shell
      label={label}
      className="flex flex-col gap-10 pb-12 md:gap-20 md:pb-24"
    >
      {/* Same height as the slider */}
      <Skeleton
        aria-hidden="true"
        className={cn("h-[440px] w-full rounded-none sm:h-[480px] lg:h-[560px]", BLOCK)}
      />

      <div
        aria-hidden="true"
        className="container mx-auto flex gap-4 overflow-hidden px-3 sm:px-4 md:px-6"
      >
        {Array.from({ length: 8 }, (_, i) => (
          <div
            key={i}
            className="flex w-[84px] shrink-0 flex-col items-center gap-2.5 sm:w-[104px]"
          >
            <Skeleton
              className={cn(
                "h-[72px] w-[72px] rounded-[26px] sm:h-[88px] sm:w-[88px] sm:rounded-[30px]",
                BLOCK,
              )}
            />
            <Skeleton className={cn("h-3 w-14 rounded-full", BLOCK)} />
          </div>
        ))}
      </div>

      {[0, 1].map((section) => (
        <section
          key={section}
          className="container mx-auto px-3 sm:px-4 md:px-6"
        >
          <SectionHeaderSkeleton />
          {/* 6 cards on a phone, 8 on a laptop: the rest is hidden like the real grid */}
          <div className={PRODUCT_GRID_CLASS} aria-hidden="true">
            {Array.from({ length: 10 }, (_, i) => (
              <div
                key={i}
                className={cn(
                  "min-w-0",
                  i >= 8 ? "hidden xl:block" : i >= 6 ? "hidden lg:block" : "",
                )}
              >
                <ProductCardSkeleton />
              </div>
            ))}
          </div>
        </section>
      ))}
    </Shell>
  );
}

// ---------------------------------------------------------------------------
// Shop page: title, search box, category chips, grid
// ---------------------------------------------------------------------------
export function ProductsListSkeleton({ label }: { label?: string }) {
  return (
    <Shell label={label} className="container mx-auto min-h-[60vh] px-4 md:px-6">
      <div aria-hidden="true" className="mb-6 flex flex-col gap-3 md:mb-8">
        <Skeleton className={cn("h-9 w-48 sm:h-11 sm:w-64", BLOCK)} />
        <Skeleton className={cn("h-4 w-72 max-w-full", BLOCK)} />
      </div>

      <div
        aria-hidden="true"
        className="mb-6 flex flex-col gap-4 rounded-[26px] bg-white p-3 shadow-card ring-1 ring-black/[0.04] sm:p-5 md:mb-10 md:rounded-[32px]"
      >
        <Skeleton className={cn("h-11 w-full rounded-full sm:h-12", BLOCK)} />
        <div className="flex gap-2 overflow-hidden">
          {Array.from({ length: 6 }, (_, i) => (
            <Skeleton
              key={i}
              className={cn("h-9 w-24 shrink-0 rounded-full sm:h-10", BLOCK)}
            />
          ))}
        </div>
      </div>

      <ProductGridSkeleton count={10} className={SHOP_GRID_CLASS} />
    </Shell>
  );
}

// ---------------------------------------------------------------------------
// One product page: gallery on one side, details on the other
// ---------------------------------------------------------------------------
export function ProductDetailSkeleton({ label }: { label?: string }) {
  return (
    <Shell label={label} className="container mx-auto px-4 py-6 md:px-6 md:py-12">
      <div
        aria-hidden="true"
        className="grid grid-cols-1 items-start gap-6 md:grid-cols-2 md:gap-10 lg:gap-14"
      >
        <div className="flex flex-col gap-3 sm:gap-4">
          <Skeleton
            className={cn(
              "aspect-square w-full rounded-[26px] sm:rounded-[32px]",
              BLOCK,
            )}
          />
          <div className="flex gap-2 sm:gap-3">
            {Array.from({ length: 4 }, (_, i) => (
              <Skeleton
                key={i}
                className={cn("h-16 w-16 shrink-0 rounded-2xl sm:h-20 sm:w-20", BLOCK)}
              />
            ))}
          </div>
        </div>

        <div className="flex flex-col gap-5 sm:gap-6">
          <div className="flex flex-col gap-3">
            <Skeleton className={cn("h-4 w-56 max-w-full", BLOCK)} />
            <Skeleton className={cn("h-9 w-4/5 sm:h-10", BLOCK)} />
            <Skeleton className={cn("h-4 w-32", BLOCK)} />
          </div>
          <Skeleton className={cn("h-10 w-40", BLOCK)} />
          <div className="flex flex-col gap-3">
            <Skeleton className={cn("h-4 w-24", BLOCK)} />
            <div className="flex gap-2">
              {Array.from({ length: 4 }, (_, i) => (
                <Skeleton
                  key={i}
                  className={cn("h-11 w-16 rounded-full", BLOCK)}
                />
              ))}
            </div>
          </div>
          <div className="flex gap-3">
            <Skeleton className={cn("h-12 w-32 rounded-full", BLOCK)} />
            <Skeleton className={cn("h-12 flex-1 rounded-full", BLOCK)} />
          </div>
          <div className="flex flex-col gap-2.5">
            <Skeleton className={cn("h-4 w-full", BLOCK)} />
            <Skeleton className={cn("h-4 w-11/12", BLOCK)} />
            <Skeleton className={cn("h-4 w-3/4", BLOCK)} />
          </div>
        </div>
      </div>
    </Shell>
  );
}

// ---------------------------------------------------------------------------
// Sellers list: title, search, seller cards
// ---------------------------------------------------------------------------
export function SellerCardSkeleton() {
  return (
    <div
      aria-hidden="true"
      className="flex h-full flex-col items-center gap-3 rounded-[22px] bg-card p-3.5 shadow-card ring-1 ring-black/[0.04] sm:rounded-3xl sm:p-6"
    >
      <Skeleton className={cn("h-16 w-16 rounded-full sm:h-20 sm:w-20", BLOCK)} />
      <Skeleton className={cn("h-5 w-3/4 rounded-full", BLOCK)} />
      <Skeleton className={cn("h-3 w-1/2 rounded-full", BLOCK)} />
    </div>
  );
}

export function SellersListSkeleton({ label }: { label?: string }) {
  return (
    <Shell label={label} className="container mx-auto min-h-[60vh] px-4 md:px-6">
      <div aria-hidden="true" className="mb-6 flex flex-col gap-3 md:mb-8">
        <Skeleton className={cn("h-9 w-44 sm:h-11 sm:w-56", BLOCK)} />
        <Skeleton className={cn("h-4 w-64 max-w-full", BLOCK)} />
      </div>
      <Skeleton
        aria-hidden="true"
        className={cn("mb-6 h-14 w-full rounded-full md:mb-10", BLOCK)}
      />
      <div
        aria-hidden="true"
        className="grid grid-cols-2 gap-2.5 sm:gap-4 md:grid-cols-4 lg:gap-5"
      >
        {Array.from({ length: 8 }, (_, i) => (
          <SellerCardSkeleton key={i} />
        ))}
      </div>
    </Shell>
  );
}

// ---------------------------------------------------------------------------
// One seller's page: dark banner, then the products
// ---------------------------------------------------------------------------
export function SellerPageSkeleton({ label }: { label?: string }) {
  return (
    <Shell label={label}>
      <div className="container mx-auto px-4 pt-6 md:px-6 md:pt-10">
        <Skeleton
          aria-hidden="true"
          className={cn("mb-4 h-4 w-28", BLOCK)}
        />
        <Skeleton
          aria-hidden="true"
          className="h-64 w-full rounded-[28px] bg-night/15 sm:h-52 sm:rounded-[36px]"
        />
      </div>
      <div className="container mx-auto px-3 py-8 sm:px-4 md:px-6">
        <ProductGridSkeleton count={10} />
      </div>
    </Shell>
  );
}

// ---------------------------------------------------------------------------
// Admin / seller dashboards: title, four figures, a large panel
// ---------------------------------------------------------------------------
export function DashboardSkeleton({ label }: { label?: string }) {
  return (
    <Shell label={label} className="flex w-full flex-col gap-6">
      <div aria-hidden="true" className="flex flex-col gap-2">
        <Skeleton className={cn("h-8 w-56", BLOCK)} />
        <Skeleton className={cn("h-4 w-72 max-w-full", BLOCK)} />
      </div>
      <div
        aria-hidden="true"
        className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4"
      >
        {Array.from({ length: 4 }, (_, i) => (
          <div
            key={i}
            className="flex flex-col gap-3 rounded-[22px] bg-white p-4 shadow-card ring-1 ring-black/[0.04] sm:p-5"
          >
            <Skeleton className={cn("h-4 w-20", BLOCK)} />
            <Skeleton className={cn("h-8 w-28", BLOCK)} />
          </div>
        ))}
      </div>
      <Skeleton
        aria-hidden="true"
        className={cn("h-72 w-full rounded-[22px] sm:h-80", BLOCK)}
      />
    </Shell>
  );
}
