// Shared by the server page AND the client component, so they can never disagree

import { AUDIENCES } from "@/lib/categories";

// A category slug like "home-garden" (the server checks that it really exists)
export const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export const VALID_SORTS = [
  "newest",
  "price_asc",
  "price_desc",
  "name_asc",
  "rating",
];

export interface ListParams {
  category: string; // "all" or a category / sub-category slug
  audience: string; // "all" or men | women | kids | unisex
  brand: string; // "" (no brand filter) or a brand name
  sort: string;
  search: string;
  page: number;
}

export function parseListParams(
  get: (key: string) => string | null | undefined
): ListParams {
  const rawCategory = (get("category") || "").toLowerCase();
  const rawAudience = get("audience") || "";
  const rawSort = get("sort") || "newest";
  const rawBrand = (get("brand") || "").trim().slice(0, 60);

  return {
    category:
      rawCategory.length <= 80 && SLUG_PATTERN.test(rawCategory)
        ? rawCategory
        : "all",
    audience: (AUDIENCES as readonly string[]).includes(rawAudience)
      ? rawAudience
      : "all",
    brand: rawBrand,
    sort: VALID_SORTS.includes(rawSort) ? rawSort : "newest",
    search: get("search") || "",
    page: Math.max(1, Math.floor(Number(get("page"))) || 1),
  };
}

export function buildListQuery(
  { category, audience, brand, sort, search, page }: ListParams,
  // sellerId: the store page lists the products of ONE store
  extra: { sellerId?: string } = {}
) {
  const qs = new URLSearchParams({
    status: "visible",
    page: String(page),
    limit: "15",
    sort,
  });
  if (category !== "all") qs.set("category", category);
  if (audience !== "all") qs.set("audience", audience);
  if (brand) qs.set("brand", brand);
  if (search) qs.set("search", search);
  if (extra.sellerId) qs.set("sellerId", extra.sellerId);
  return qs.toString();
}
