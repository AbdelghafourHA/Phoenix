import type { Request, Response, NextFunction } from "express";
import { hasSessionCookie } from "../utils/session";

// Protection against CSRF (a malicious website making your browser send a
// request to our API while you are logged in).
//
// Layer 1: the cookie's SameSite setting (browsers do not send it cross-site).
// Layer 2 (this file): every request that CHANGES something must come from one
// of OUR websites. Browsers always tell the truth in the Origin header and
// scripts cannot change it.

const UNSAFE_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

const allowedOrigins = (process.env.CLIENT_URL || "http://localhost:3000")
  .split(",")
  .map((origin) => origin.trim().replace(/\/+$/, ""))
  .filter(Boolean);

const originOf = (value: string): string | null => {
  try {
    return new URL(value).origin;
  } catch {
    return null;
  }
};

const reject = (res: Response): void => {
  res.status(403).json({
    status: "error",
    message: "Request blocked: it did not come from our website",
  });
};

export const originGuard = (
  req: Request,
  res: Response,
  next: NextFunction
): void => {
  if (!UNSAFE_METHODS.has(req.method)) {
    next();
    return;
  }

  const origin = req.headers.origin;

  // A browser always sends Origin on these requests: it must be one of ours.
  // ("null" is sent by sandboxed pages and some redirects: refused too)
  if (typeof origin === "string") {
    if (allowedOrigins.includes(origin)) {
      next();
    } else {
      reject(res);
    }
    return;
  }

  // No Origin header: not a browser request in the normal way (curl, Postman,
  // another server). With no login cookie there is nothing to hijack, so it
  // passes. With a login cookie we need another proof, the Referer.
  if (!hasSessionCookie(req)) {
    next();
    return;
  }

  const referer = req.headers.referer;
  const refererOrigin = typeof referer === "string" ? originOf(referer) : null;

  if (refererOrigin && allowedOrigins.includes(refererOrigin)) {
    next();
    return;
  }

  reject(res);
};
