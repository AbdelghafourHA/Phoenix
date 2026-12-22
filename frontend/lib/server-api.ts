import { cache } from "react";
import type { CategoryNode } from "@/lib/categories";
import type { HeroData } from "@/lib/hero";

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:5000/api";
const SERVER_FETCH_TIMEOUT_MS = 5_000;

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

async function serverFetch(url: string) {
  const signal = AbortSignal.timeout(SERVER_FETCH_TIMEOUT_MS);
  let res: Response;
  try {
    res = await fetch(url, { signal, next: { revalidate: 60 } });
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
  const res = await serverFetch(`${API_URL}/products/${id}`);
  if (res.status === 404) return null;
  if (!res.ok)
    throw new ServerApiError(`Backend returned ${res.status}`, res.status);
  const json = await res.json();
  return json?.data?.product ?? null;
});

export const getProducts = cache(async (query: string) => {
  const res = await serverFetch(`${API_URL}/products?${query}`);
  if (!res.ok)
    throw new ServerApiError(`Backend returned ${res.status}`, res.status);
  const json = await res.json();
  return {
    products: json?.data?.products ?? [],
    pagination: json?.pagination ?? null,
  };
});

export const getCategories = cache(async (): Promise<CategoryNode[]> => {
  const res = await serverFetch(`${API_URL}/categories`);
  if (!res.ok)
    throw new ServerApiError(`Backend returned ${res.status}`, res.status);
  const json = await res.json();
  return json?.data?.categories ?? [];
});

export const getSellers = cache(async (query: string) => {
  const res = await serverFetch(`${API_URL}/sellers?${query}`);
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
    const res = await serverFetch(`${API_URL}/sellers/${id}`);
    if (res.status === 404) return null;
    if (!res.ok)
      throw new ServerApiError(`Backend returned ${res.status}`, res.status);
    const json = await res.json();
    return json?.data?.seller ?? null;
  },
);

export const getFeaturedSellers = cache(async (limit = 4) => {
  const res = await serverFetch(`${API_URL}/sellers/featured?limit=${limit}`);
  if (!res.ok)
    throw new ServerApiError(`Backend returned ${res.status}`, res.status);
  const json = await res.json();
  return json?.data?.sellers ?? [];
});

export const getHero = cache(async (): Promise<HeroData> => {
  const res = await serverFetch(`${API_URL}/hero`);
  if (!res.ok)
    throw new ServerApiError(`Backend returned ${res.status}`, res.status);
  const json = await res.json();
  return {
    slides: json?.data?.slides ?? [],
    autoplaySeconds: Number(json?.data?.autoplaySeconds) || 4,
  };
});
