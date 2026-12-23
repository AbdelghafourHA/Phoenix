import { cache } from "react";
import type { CategoryNode } from "@/lib/categories";
import type { HeroData } from "@/lib/hero";

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:5000/api";
const SERVER_FETCH_TIMEOUT_MS = 5_000;

// ---------------------------------------------------------------------------
// Caching of the data that visitors read (read this before changing numbers)
//
// Every answer is kept in Next.js's data cache and shared by ALL visitors, so
// 10 000 people opening the home page cost the API ONE request, not 10 000.
//
// 1. When a seller or the admin changes something, the API calls
//    /api/revalidate (app/api/revalidate/route.ts) with the TAGS of the data
//    that changed, and the next visitor gets fresh data at once.
// 2. The number of seconds below is only a safety net, in case that call is
//    lost. It is long when REVALIDATE_SECRET is set (the instant refresh
//    works) and short (60 s) when it is not.
//
// Tags (the API uses the same names, see backend utils/revalidate.ts):
//   products        lists of products (home, shop, brands)
//   product:<id>    one product page
//   products-bulk   every product page (bulk edits, categories, sellers)
//   categories      the category tree
//   sellers         seller lists and seller pages
//   hero            the home page slider
// ---------------------------------------------------------------------------
const INSTANT_REFRESH = Boolean(process.env.REVALIDATE_SECRET);
const safetyNet = (seconds: number) => (INSTANT_REFRESH ? seconds : 60);

// The API does not count its own website like a visitor (all visitors share
// the website server's address). Optional: without the key nothing changes.
const INTERNAL_KEY = process.env.INTERNAL_API_KEY;

/** API errors other than a genuine 404 should reach the route error boundary. */
export class ServerApiError extends Error {
  constructor(
    message: string,
    public readonly status?: number,
  ) {
    super(message);
    this.name = "ServerApiError";
  }
}

async function serverFetch(url: string, tags: string[], revalidate: number) {
  const signal = AbortSignal.timeout(SERVER_FETCH_TIMEOUT_MS);
  let res: Response;
  try {
    res = await fetch(url, {
      signal,
      headers: INTERNAL_KEY ? { "x-internal-key": INTERNAL_KEY } : undefined,
      next: { revalidate, tags },
    });
  } catch (error) {
    const reason =
      error instanceof Error && error.name === "TimeoutError"
        ? "timed out"
        : "failed";
    throw new ServerApiError(`Backend request ${reason}`);
  }
  return res;
}

// cache() makes generateMetadata and the page share ONE request
export const getProduct = cache(async (id: string) => {
  const res = await serverFetch(
    `${API_URL}/products/${id}`,
    [`product:${id}`, "products-bulk"],
    safetyNet(300),
  );
  if (res.status === 404) return null;
  if (!res.ok)
    throw new ServerApiError(`Backend returned ${res.status}`, res.status);
  const json = await res.json();
  return json?.data?.product ?? null;
});

export const getProducts = cache(async (query: string) => {
  // A search is typed freely (millions of possible words): it is kept only a
  // few seconds so the cache is not filled with searches nobody repeats.
  const isSearch = /(^|&)search=/.test(query);
  const res = await serverFetch(
    `${API_URL}/products?${query}`,
    isSearch ? [] : ["products"],
    isSearch ? 30 : safetyNet(120),
  );
  if (!res.ok)
    throw new ServerApiError(`Backend returned ${res.status}`, res.status);
  const json = await res.json();
  return {
    products: json?.data?.products ?? [],
    pagination: json?.pagination ?? null,
  };
});

// Light list for the sitemap: only the id, the name and the date of each
// product (backend GET /products/sitemap). Kept an hour: Google reads the
// sitemap rarely, so it does not follow the instant refresh.
export const getSitemapProducts = cache(
  async (page: number, limit: number) => {
    const res = await serverFetch(
      `${API_URL}/products/sitemap?page=${page}&limit=${limit}`,
      [],
      3600,
    );
    if (!res.ok)
      throw new ServerApiError(`Backend returned ${res.status}`, res.status);
    const json = await res.json();
    return {
      products: json?.data?.products ?? [],
      pagination: json?.pagination ?? null,
    };
  },
);

export const getCategories = cache(async (): Promise<CategoryNode[]> => {
  const res = await serverFetch(
    `${API_URL}/categories`,
    ["categories"],
    safetyNet(600),
  );
  if (!res.ok)
    throw new ServerApiError(`Backend returned ${res.status}`, res.status);
  const json = await res.json();
  return json?.data?.categories ?? [];
});

export const getSellers = cache(async (query: string) => {
  const res = await serverFetch(
    `${API_URL}/sellers?${query}`,
    ["sellers"],
    safetyNet(300),
  );
  if (!res.ok)
    throw new ServerApiError(`Backend returned ${res.status}`, res.status);
  const json = await res.json();
  return {
    sellers: json?.data?.sellers ?? [],
    pagination: json?.pagination ?? null,
  };
});

export interface SellerProfile {
  _id: string;
  name: string;
  image?: string;
  isFeatured: boolean;
  memberSince: string;
  productCount: number;
  reviewCount: number;
  rating: number | null;
  categoryIds: string[];
}

export const getSeller = cache(
  async (id: string): Promise<SellerProfile | null> => {
    const res = await serverFetch(
      `${API_URL}/sellers/${id}`,
      ["sellers"],
      safetyNet(300),
    );
    if (res.status === 404) return null;
    if (!res.ok)
      throw new ServerApiError(`Backend returned ${res.status}`, res.status);
    const json = await res.json();
    return json?.data?.seller ?? null;
  },
);

export const getFeaturedSellers = cache(async (limit = 4) => {
  const res = await serverFetch(
    `${API_URL}/sellers/featured?limit=${limit}`,
    ["sellers"],
    safetyNet(300),
  );
  if (!res.ok)
    throw new ServerApiError(`Backend returned ${res.status}`, res.status);
  const json = await res.json();
  return json?.data?.sellers ?? [];
});

export const getHero = cache(async (): Promise<HeroData> => {
  const res = await serverFetch(`${API_URL}/hero`, ["hero"], safetyNet(300));
  if (!res.ok)
    throw new ServerApiError(`Backend returned ${res.status}`, res.status);
  const json = await res.json();
  return {
    slides: json?.data?.slides ?? [],
    autoplaySeconds: Number(json?.data?.autoplaySeconds) || 4,
  };
});
