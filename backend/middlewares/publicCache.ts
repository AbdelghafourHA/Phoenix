import { Request, Response, NextFunction } from "express";
import { hasSessionCookie } from "../utils/session";

// Short in-memory cache for PUBLIC list answers (e.g. GET /api/products).
// Only guests are served from it: a logged-in user (seller, admin) can see
// other products, so their answers are never stored or reused.
// The cache lives in this process only and is lost on restart, which is fine
// for a TTL of a few seconds.

const MAX_ENTRIES = 300;

// Only the statuses everyone may see. Any other value ("draft", "all"...)
// depends on who asks, so it always goes to the controller.
const PUBLIC_STATUSES = new Set(["", "active", "visible"]);

type Entry = { body: unknown; expiresAt: number };

// A Map keeps insertion order: the first key is the oldest entry
const cache = new Map<string, Entry>();

const store = (key: string, body: unknown, ttlMs: number): void => {
  cache.delete(key);
  if (cache.size >= MAX_ENTRIES) {
    // Drop expired entries first, then the oldest ones if still full
    const now = Date.now();
    for (const [k, entry] of cache) {
      if (entry.expiresAt <= now) cache.delete(k);
    }
    while (cache.size >= MAX_ENTRIES) {
      const oldest = cache.keys().next().value;
      if (oldest === undefined) break;
      cache.delete(oldest);
    }
  }
  cache.set(key, { body, expiresAt: Date.now() + ttlMs });
};

// Usage: router.get("/", publicCache(20), optionalAuth, controller)
export const publicCache =
  (ttlSeconds: number) =>
  (req: Request, res: Response, next: NextFunction): void => {
    const status =
      typeof req.query.status === "string" ? req.query.status : undefined;
    const cacheable =
      req.method === "GET" &&
      !hasSessionCookie(req) &&
      // A repeated or nested ?status (array/object) is not cacheable either
      (req.query.status === undefined ||
        (status !== undefined && PUBLIC_STATUSES.has(status)));

    if (!cacheable) {
      next();
      return;
    }

    const key = req.originalUrl;
    const hit = cache.get(key);

    if (hit && hit.expiresAt > Date.now()) {
      res.set("X-Cache", "HIT");
      res.status(200).json(hit.body);
      return;
    }
    if (hit) cache.delete(key);

    // Store the answer when the controller sends it, but only a 200
    const originalJson = res.json.bind(res);
    res.json = (body: unknown) => {
      if (res.statusCode === 200) store(key, body, ttlSeconds * 1000);
      return originalJson(body);
    };

    res.set("X-Cache", "MISS");
    next();
  };
