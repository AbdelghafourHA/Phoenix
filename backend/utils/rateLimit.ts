import type { Request, Response, NextFunction } from "express";
import RateLimit from "../models/RateLimit";
import { sha256 } from "./session";

// Limits stored in MongoDB (see models/RateLimit.ts).
// If the database has a problem the limiter lets the request through (and
// logs it): the rest of the request needs the database anyway.

const keyOf = (name: string, value: string): string =>
  sha256(`${name}:${value}`);

// How many times has this key been hit in the current window?
export const getCount = async (
  name: string,
  value: string
): Promise<number> => {
  try {
    const doc = await RateLimit.findOne({
      key: keyOf(name, value),
      resetAt: { $gt: new Date() },
    })
      .select("count")
      .lean();
    return doc?.count ?? 0;
  } catch (error) {
    console.error("Rate limit read failed:", error);
    return 0;
  }
};

// Adds one hit. The window starts at the first hit and ends windowMs later.
// One atomic database operation: safe when many requests arrive together.
export const addHit = async (
  name: string,
  value: string,
  windowMs: number
): Promise<number> => {
  const key = keyOf(name, value);

  const run = async (): Promise<number> => {
    const now = new Date();
    const result: any = await RateLimit.collection.findOneAndUpdate(
      { key },
      [
        {
          $set: {
            count: {
              $cond: [{ $gt: ["$resetAt", now] }, { $add: ["$count", 1] }, 1],
            },
            resetAt: {
              $cond: [
                { $gt: ["$resetAt", now] },
                "$resetAt",
                new Date(now.getTime() + windowMs),
              ],
            },
          },
        },
      ],
      { upsert: true, returnDocument: "after" }
    );
    const doc = result && "count" in result ? result : result?.value;
    return Number(doc?.count ?? 1);
  };

  try {
    try {
      return await run();
    } catch (error: any) {
      // Two first hits at the very same moment: the second one lost the
      // insert race. The row exists now, so the retry simply adds to it.
      if (error?.code === 11000) return await run();
      throw error;
    }
  } catch (error) {
    console.error("Rate limit write failed:", error);
    return 0;
  }
};

export const clearHits = async (
  name: string,
  value: string
): Promise<void> => {
  try {
    await RateLimit.deleteOne({ key: keyOf(name, value) });
  } catch (error) {
    console.error("Rate limit reset failed:", error);
  }
};

// Seconds until a key is free again (for the Retry-After header)
export const secondsLeft = async (
  name: string,
  value: string
): Promise<number> => {
  try {
    const doc = await RateLimit.findOne({ key: keyOf(name, value) })
      .select("resetAt")
      .lean();
    if (!doc) return 0;
    return Math.max(0, Math.ceil((doc.resetAt.getTime() - Date.now()) / 1000));
  } catch {
    return 0;
  }
};

export const sendTooMany = (
  res: Response,
  message: string,
  retryAfterSeconds?: number
): void => {
  if (retryAfterSeconds && retryAfterSeconds > 0) {
    res.setHeader("Retry-After", String(retryAfterSeconds));
  }
  res.status(429).json({ status: "error", message });
};

// Express middleware: every request counts. Used for register, forgot-password,
// resend-verification and the one-time links.
export const limitRequests =
  (options: {
    name: string;
    limit: number;
    windowMs: number;
    message: string;
    // What the limit is "per": the IP by default
    by?: (req: Request) => string;
  }) =>
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    const who = options.by ? options.by(req) : String(req.ip ?? "unknown");
    const count = await addHit(options.name, who, options.windowMs);

    if (count > options.limit) {
      sendTooMany(
        res,
        options.message,
        await secondsLeft(options.name, who)
      );
      return;
    }
    next();
  };

// Run once when the server starts. If the counters cannot work (for example an
// old MongoDB version) the limits would silently do nothing, so we shout instead.
export const checkRateLimiter = async (): Promise<void> => {
  const probe = `probe-${Date.now()}`;
  const first = await addHit("startup-check", probe, 60_000);
  const second = await addHit("startup-check", probe, 60_000);
  await clearHits("startup-check", probe);

  if (first === 1 && second === 2) {
    console.log("✅ Rate limiter works (stored in MongoDB)");
  } else {
    console.error(
      "❌ The rate limiter does NOT work: login and password protection are weakened. Check MongoDB (version 4.2 or newer is required)."
    );
  }
};
