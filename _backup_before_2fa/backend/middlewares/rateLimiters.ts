import { Request } from "express";
import { rateLimit } from "express-rate-limit";

const tooMany = (message: string) => ({ status: "error", message });

// General limit for the whole API.
// Generous on purpose: many real users can share one IP (mobile networks, wifi).
export const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  limit: 1000,
  standardHeaders: true,
  legacyHeaders: false,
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
  message: tooMany(
    "Too many images uploaded. Please wait a while and try again"
  ),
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
