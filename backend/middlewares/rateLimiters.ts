import { Request } from "express";
import { rateLimit } from "express-rate-limit";
import { timingSafeEqual } from "crypto";

const tooMany = (message: string) => ({ status: "error", message });

// The website server proves who it is with a secret header (INTERNAL_API_KEY).
// Optional: without the variable nobody is treated as internal.
export const isInternalRequest = (req: Request): boolean => {
  const key = (process.env.INTERNAL_API_KEY ?? "").trim();
  if (key.length < 16) return false;
  const given = req.headers["x-internal-key"];
  if (typeof given !== "string") return false;
  const a = Buffer.from(given);
  const b = Buffer.from(key);
  return a.length === b.length && timingSafeEqual(a, b);
};

// General limit for the whole API: it is only a safety net against a runaway
// script. The sensitive routes (login, register, orders, uploads, AI...) have
// their own much stricter limits below.
// It must be GENEROUS: on mobile networks hundreds of real customers share ONE
// public IP address, and every page makes several API calls.
export const apiLimiter = rateLimit({
  windowMs: 60 * 1000, // 1 minute
  limit: 1200,
  standardHeaders: true,
  legacyHeaders: false,
  // Our own website server (Vercel) sends a secret header. All its visitors
  // share the same few IP addresses, so it must not be counted like a visitor.
  skip: (req) => isInternalRequest(req),
  message: tooMany("Too many requests, please try again later"),
});

// Login: only FAILED attempts count (successful logins are not counted),
// so a real user is never blocked, but password guessing is.
export const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  limit: 10,
  skipSuccessfulRequests: true,
  standardHeaders: true,
  legacyHeaders: false,
  message: tooMany("Too many login attempts, please try again in 15 minutes"),
});

// Register: stops bots from creating accounts in bulk
export const registerLimiter = rateLimit({
  windowMs: 60 * 60 * 1000, // 1 hour
  limit: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: tooMany("Too many accounts created, please try again later"),
});

// Checkout: a real customer places a few orders a day, never dozens
export const orderLimiter = rateLimit({
  windowMs: 60 * 60 * 1000, // 1 hour
  limit: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: tooMany("Too many orders, please try again later"),
});

// AI writer: the limit is per SELLER (not per IP). Only successful answers
// count, so an AI outage never uses up a seller's allowance.
const perSeller = (req: Request) =>
  String((req as any).user?.id ?? "anonymous");

// CSV import: per SELLER. A preview and a real import both count.
export const importLimiter = rateLimit({
  windowMs: 10 * 60 * 1000, // 10 minutes
  limit: 15,
  keyGenerator: perSeller,
  standardHeaders: true,
  legacyHeaders: false,
  message: tooMany("Too many imports. Please wait a few minutes and try again"),
});

// Image uploads: per SELLER. They fill the Cloudinary storage, so a seller (or a
// stolen seller session) cannot upload without end. The hourly limit is higher
// than one full CSV import with photos (600). Only successful uploads count.
export const uploadHourlyLimiter = rateLimit({
  windowMs: 60 * 60 * 1000, // 1 hour
  limit: 800,
  keyGenerator: perSeller,
  skipFailedRequests: true,
  standardHeaders: true,
  legacyHeaders: false,
  message: tooMany("Too many images uploaded. Please wait a while and try again"),
});

export const uploadDailyLimiter = rateLimit({
  windowMs: 24 * 60 * 60 * 1000, // 1 day
  limit: 3000,
  keyGenerator: perSeller,
  skipFailedRequests: true,
  standardHeaders: true,
  legacyHeaders: false,
  message: tooMany("Too many images uploaded today. Please try again tomorrow"),
});

// Videos are much bigger than photos: a seller needs a few per day, not hundreds
export const videoUploadLimiter = rateLimit({
  windowMs: 60 * 60 * 1000, // 1 hour
  limit: 20,
  keyGenerator: perSeller,
  skipFailedRequests: true,
  standardHeaders: true,
  legacyHeaders: false,
  message: tooMany("Too many videos uploaded. Please wait a while and try again"),
});

// Reviews: per CUSTOMER. A person writes a few reviews a day (and may fix a
// typo), never dozens. Only successful writes count.
export const reviewWriteLimiter = rateLimit({
  windowMs: 60 * 60 * 1000, // 1 hour
  limit: 20,
  keyGenerator: perSeller,
  skipFailedRequests: true,
  standardHeaders: true,
  legacyHeaders: false,
  message: tooMany("Too many review changes. Please try again later"),
});

export const aiHourlyLimiter = rateLimit({
  windowMs: 60 * 60 * 1000, // 1 hour
  limit: 6,
  keyGenerator: perSeller,
  skipFailedRequests: true,
  standardHeaders: true,
  legacyHeaders: false,
  message: tooMany(
    "You used the AI assistant a lot this hour. Please try again later"
  ),
});

export const aiDailyLimiter = rateLimit({
  windowMs: 24 * 60 * 60 * 1000, // 1 day
  limit: 10,
  keyGenerator: perSeller,
  skipFailedRequests: true,
  standardHeaders: true,
  legacyHeaders: false,
  message: tooMany(
    "You reached today's limit of the AI assistant. Try again tomorrow"
  ),
});
