// Tells the website (Next.js on Vercel) that something changed, so the pages it
// kept in its cache are rebuilt at once instead of after a timer.
//
// How it works:
//  - the website keeps products, categories, sellers and the home slider in its
//    cache for a long time (cheap and fast for every visitor);
//  - when a seller or an admin changes data, the API calls the website's
//    /api/revalidate with a secret and the list of "tags" that changed;
//  - the website throws away exactly those cached answers.
//
// It never blocks or breaks a request: failures are only logged. If the two
// environment variables are not set, nothing is sent (the cache then simply
// renews itself when its timer ends).
//
//  FRONTEND_URL        = https://your-website.com   (no trailing slash)
//  REVALIDATE_SECRET   = a long random text, the SAME value on the website

import { clearAllCaches } from "./ttlCache";
import { clearPublicCache } from "../middlewares/publicCache";

export const TAGS = {
  // product lists, the home page, brands, sitemap
  products: "products",
  // every product page (used when many products change at once)
  productPages: "products-bulk",
  // one product page
  product: (id: string) => `product:${id}`,
  categories: "categories",
  sellers: "sellers",
  hero: "hero",
} as const;

const FLUSH_DELAY_MS = 400;
const MIN_GAP_MS = 1_000;
const MAX_TAGS_PER_CALL = 200;
const TIMEOUT_MS = 5_000;

let queued = new Set<string>();
let timer: NodeJS.Timeout | null = null;
let lastSent = 0;
let warned = false;

const settings = () => {
  // FRONTEND_URL, or else the first address of CLIENT_URL
  const base = (
    process.env.FRONTEND_URL ||
    (process.env.CLIENT_URL || "").split(",")[0] ||
    ""
  )
    .trim()
    .replace(/\/+$/, "");
  const secret = (process.env.REVALIDATE_SECRET || "").trim();
  return base && secret ? { base, secret } : null;
};

const flush = async (): Promise<void> => {
  timer = null;
  const tags = [...queued].slice(0, MAX_TAGS_PER_CALL);
  const rest = [...queued].slice(MAX_TAGS_PER_CALL);
  queued = new Set(rest);
  if (rest.length > 0) schedule();
  if (tags.length === 0) return;

  const config = settings();
  if (!config) return;

  lastSent = Date.now();
  try {
    const res = await fetch(`${config.base}/api/revalidate`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-revalidate-secret": config.secret,
      },
      body: JSON.stringify({ tags }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) {
      console.error(`Website revalidation refused (${res.status})`);
    }
  } catch (error) {
    console.error("Website revalidation failed:", (error as Error).message);
  }
};

const schedule = (): void => {
  if (timer) return;
  // Calls are grouped: one request for a burst of changes, at most 1 per second
  const wait = Math.max(FLUSH_DELAY_MS, lastSent + MIN_GAP_MS - Date.now());
  timer = setTimeout(() => void flush(), wait);
  timer.unref?.();
};

// Call this after data that visitors can see was changed
export const revalidateTags = (...tags: string[]): void => {
  // The API's own short caches must forget the old answers too
  clearPublicCache();
  clearAllCaches();

  if (!settings()) {
    if (!warned && process.env.NODE_ENV === "production") {
      warned = true;
      console.warn(
        "⚠️ FRONTEND_URL / REVALIDATE_SECRET are not set: the website will show changes only when its cache timer ends"
      );
    }
    return;
  }

  for (const tag of tags) queued.add(tag);
  schedule();
};

// Changes in the products of an order (stock): only those product pages
export const revalidateProducts = (productIds: (string | { toString(): string })[]): void => {
  const unique = [...new Set(productIds.map((id) => String(id)))];
  if (unique.length === 0) return;
  revalidateTags(...unique.map((id) => TAGS.product(id)));
};
