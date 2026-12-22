import { Request, Response, NextFunction } from "express";
import { createHash } from "crypto";
import { gzipSync } from "zlib";
import { hasSessionCookie } from "../utils/session";

// Short in-memory cache for PUBLIC answers (product lists, one product, the
// sellers pages, the categories, the home slider...).
//
// - Only guests are served from it: a logged-in user (seller, admin) can see
//   other things (drafts...), so their answers are never stored or reused.
// - A cached answer is stored already serialized AND already compressed, so a
//   cache hit costs almost no CPU (no JSON.stringify, no gzip, no ETag work).
// - "Single flight": if 300 visitors ask for the same missing answer at the
//   same moment, only the first one reaches the database; the others wait for
//   its result. (Without this, a cache miss on a busy page sends 300 identical
//   queries to MongoDB at once.)
// - Public answers also carry Cache-Control: s-maxage, so a CDN placed in front
//   of the API (Cloudflare...) can keep them too.
// - clearPublicCache() empties everything. It is called whenever a seller or
//   an admin changes something, so a new price shows up at once.
//
// The cache lives in this process only and is lost on restart: fine.

const MAX_ENTRIES = 300;
// An answer bigger than this is not worth keeping in memory
const MAX_BODY_BYTES = 1_000_000;
// How long a follower waits for the first request before asking the database
const MAX_WAIT_MS = 8_000;

// Only the statuses everyone may see. Any other value ("draft", "all"...)
// depends on who asks, so it always goes to the controller.
const PUBLIC_STATUSES = new Set(["", "active", "visible"]);

type Entry = {
  text: string;
  gzip: Buffer | null;
  etag: string;
  expiresAt: number;
};

// A Map keeps insertion order: the first key is the oldest entry
const cache = new Map<string, Entry>();
// key -> resolves when the request that is filling it has finished
const pending = new Map<string, Promise<void>>();

// Goes up at every clear: an answer computed from data read BEFORE the clear
// must not be kept (it would show the old price for another TTL)
let generation = 0;

export const clearPublicCache = (): void => {
  generation++;
  cache.clear();
  pending.clear();
};

const store = (key: string, body: unknown, ttlMs: number): void => {
  let text: string;
  try {
    text = JSON.stringify(body);
  } catch {
    return;
  }
  if (text === undefined || Buffer.byteLength(text) > MAX_BODY_BYTES) return;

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

  // Small answers are not worth compressing
  const gzip = text.length > 1024 ? gzipSync(text) : null;
  const etag = `W/"${createHash("sha1").update(text).digest("base64url")}"`;
  cache.set(key, { text, gzip, etag, expiresAt: Date.now() + ttlMs });
};

const cacheControl = (ttlSeconds: number, browserSeconds: number): string =>
  `public, max-age=${browserSeconds}, s-maxage=${ttlSeconds}, stale-while-revalidate=${
    ttlSeconds * 3
  }`;

const sendEntry = (
  req: Request,
  res: Response,
  entry: Entry,
  ttlSeconds: number,
  browserSeconds: number
): void => {
  res.set("X-Cache", "HIT");
  res.set("Cache-Control", cacheControl(ttlSeconds, browserSeconds));
  res.set("ETag", entry.etag);

  if (req.headers["if-none-match"] === entry.etag) {
    res.status(304).end();
    return;
  }

  res.set("Content-Type", "application/json; charset=utf-8");
  res.vary("Accept-Encoding");

  if (entry.gzip && req.acceptsEncodings("gzip") === "gzip") {
    res.set("Content-Encoding", "gzip");
    res.status(200).send(entry.gzip);
    return;
  }
  res.status(200).send(entry.text);
};

// Usage: router.get("/", publicCache(20), optionalAuth, controller)
// browserSeconds: how long the visitor's browser may reuse the answer without
// asking at all (0 = it asks every time, and usually gets a tiny "304 not
// modified"). Use more only for data that changes rarely (categories, slider).
export const publicCache =
  (ttlSeconds: number, browserSeconds = 0) =>
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    const status =
      typeof req.query.status === "string" ? req.query.status : undefined;
    const cacheable =
      req.method === "GET" &&
      !hasSessionCookie(req) &&
      // A repeated or nested ?status (array/object) is not cacheable either
      (req.query.status === undefined ||
        (status !== undefined && PUBLIC_STATUSES.has(status)));

    if (!cacheable) {
      // A logged-in visitor's answer must never be kept by a proxy or a CDN
      if (req.method === "GET") res.set("Cache-Control", "private, no-store");
      next();
      return;
    }

    const key = req.originalUrl;

    const read = (): Entry | null => {
      const hit = cache.get(key);
      if (!hit) return null;
      if (hit.expiresAt > Date.now()) return hit;
      cache.delete(key);
      return null;
    };

    let hit = read();
    if (hit) {
      sendEntry(req, res, hit, ttlSeconds, browserSeconds);
      return;
    }

    // Somebody is already asking the database for this exact answer: wait
    const leader = pending.get(key);
    if (leader) {
      let timer: NodeJS.Timeout | undefined;
      await Promise.race([
        leader,
        new Promise<void>((resolve) => {
          timer = setTimeout(resolve, MAX_WAIT_MS);
        }),
      ]);
      clearTimeout(timer);
      hit = read();
      if (hit) {
        sendEntry(req, res, hit, ttlSeconds, browserSeconds);
        return;
      }
      // The first request failed (or was too slow): do the work ourselves
      next();
      return;
    }

    // We are the first: everybody who comes next waits for us
    const startedIn = generation;
    let release!: () => void;
    const mine = new Promise<void>((resolve) => {
      release = resolve;
    });
    pending.set(key, mine);
    const done = (): void => {
      if (pending.get(key) === mine) pending.delete(key);
      release();
    };
    res.once("finish", done);
    res.once("close", done);

    // Store the answer when the controller sends it, but only a 200
    const originalJson = res.json.bind(res);
    res.json = (body: unknown) => {
      if (res.statusCode === 200 && startedIn === generation) {
        store(key, body, ttlSeconds * 1000);
      }
      if (res.statusCode === 200) {
        res.set("Cache-Control", cacheControl(ttlSeconds, browserSeconds));
      }
      return originalJson(body);
    };

    res.set("X-Cache", "MISS");
    next();
  };
