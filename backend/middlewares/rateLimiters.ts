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
