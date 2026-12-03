// Shared by the server page AND the client component, so they can never disagree

import { SLUG_PATTERN } from "@/lib/product-list";

export const SELLER_SORTS = ["featured", "products", "newest", "rating"];

export interface SellerListParams {
  category: string; // "all" or a category / sub-category slug
  sort: string;
  search: string;
  page: number;
}

export function parseSellerParams(
  get: (key: string) => string | null | undefined
): SellerListParams {
  const rawCategory = (get("category") || "").toLowerCase();
  const rawSort = get("sort") || "featured";

  return {
    category:
      rawCategory.length <= 80 && SLUG_PATTERN.test(rawCategory)
        ? rawCategory
        : "all",
    sort: SELLER_SORTS.includes(rawSort) ? rawSort : "featured",
    search: (get("search") || "").slice(0, 100),
    page: Math.max(1, Math.floor(Number(get("page"))) || 1),
  };
}

export function buildSellerQuery({
  category,
  sort,
  search,
  page,
}: SellerListParams) {
  const qs = new URLSearchParams({ page: String(page), sort });
  if (category !== "all") qs.set("category", category);
  if (search) qs.set("search", search);
  return qs.toString();
}
