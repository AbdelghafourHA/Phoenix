import { cn } from "@/lib/utils";

// ONE grid for every product list in the store:
// phones 2 per row (small cards), tablets 3, laptops 4, large screens 5.
export const PRODUCT_GRID_CLASS =
  "grid grid-cols-2 gap-2.5 sm:gap-4 md:grid-cols-3 lg:grid-cols-4 lg:gap-5 xl:grid-cols-5";

export default function ProductGrid({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return <div className={cn(PRODUCT_GRID_CLASS, className)}>{children}</div>;
}
