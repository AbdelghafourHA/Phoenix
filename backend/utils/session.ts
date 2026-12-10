import crypto from "crypto";
import type { Request, Response, CookieOptions } from "express";
import Session from "../models/Session";
import User from "../models/User";
import { env } from "../config/env";

// ---------------------------------------------------------------------------
// Settings
// ---------------------------------------------------------------------------

const DAY = 24 * 60 * 60 * 1000;
// Logged out after 7 days WITHOUT using the site...
const IDLE_MS = 7 * DAY;
// ...and after 30 days at most, even if used every day
const ABSOLUTE_MS = 30 * DAY;
// "Last used" is refreshed at most once an hour (saves a database write per request)
const TOUCH_EVERY_MS = 60 * 60 * 1000;
// One person can be logged in on at most this many devices; the oldest one is dropped
const MAX_SESSIONS_PER_USER = 10;

const IS_PROD = env.NODE_ENV === "production";

// lax  = website and API on the SAME site (www.shop.dz + api.shop.dz, or localhost)
// none = website and API on DIFFERENT sites (vercel.app + onrender.com).
//        Works in Chrome, but Safari / iPhone blocks it: use a custom domain.
export const SAME_SITE: "lax" | "none" = env.COOKIE_SAMESITE ?? "lax";

// Secure = the cookie is only ever sent over HTTPS
const SECURE = IS_PROD || SAME_SITE === "none";

// "__Host-" makes the browser refuse any cookie of this name that was not set
// by this exact host over HTTPS (it blocks cookie injection from sibling subdomains)
export const COOKIE_NAME = SECURE ? "__Host-sid" : "sid";

const cookieOptions = (): CookieOptions => ({
  httpOnly: true, // JavaScript can never read it (an XSS bug cannot steal the login)
  secure: SECURE,
  sameSite: SAME_SITE,
  path: "/",
});

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

export const sha256 = (value: string): string =>
  crypto.createHash("sha256").update(value).digest("hex");

export const readCookie = (req: Request, name: string): string | undefined => {
  const header = req.headers.cookie;
  if (!header) return undefined;

  for (const part of header.split(";")) {
    const index = part.indexOf("=");
    if (index < 0) continue;
    if (part.slice(0, index).trim() !== name) continue;
    try {
      return decodeURIComponent(part.slice(index + 1).trim());
    } catch {
      return undefined;
    }
  }
  return undefined;
};

export const hasSessionCookie = (req: Request): boolean =>
  readCookie(req, COOKIE_NAME) !== undefined;

// ---------------------------------------------------------------------------
// Create / end sessions
// ---------------------------------------------------------------------------

export const createSession = async (
  req: Request,
  res: Response,
  userId: string
): Promise<void> => {
  // A browser that logs in again must not keep the old session alive
  const oldToken = readCookie(req, COOKIE_NAME);
  if (oldToken) {
    await Session.deleteOne({ tokenHash: sha256(oldToken) });
  }

  const token = crypto.randomBytes(32).toString("base64url");
  const now = Date.now();

  await Session.create({
    tokenHash: sha256(token),
    user: userId,
    userAgent: String(req.headers["user-agent"] ?? "").slice(0, 300),
    ip: String(req.ip ?? "").slice(0, 64),
    lastUsedAt: new Date(now),
    expiresAt: new Date(now + IDLE_MS),
    absoluteExpiresAt: new Date(now + ABSOLUTE_MS),
  });

  // Keep only the newest sessions of this user
  const surplus = await Session.find({ user: userId })
    .sort({ createdAt: -1 })
    .skip(MAX_SESSIONS_PER_USER)
    .select("_id")
    .lean();
  if (surplus.length > 0) {
    await Session.deleteMany({ _id: { $in: surplus.map((s) => s._id) } });
  }

  res.cookie(COOKIE_NAME, token, { ...cookieOptions(), maxAge: ABSOLUTE_MS });
};

export const clearSessionCookie = (res: Response): void => {
  res.clearCookie(COOKIE_NAME, cookieOptions());
};

// Logout of THIS browser
export const destroyCurrentSession = async (
  req: Request,
  res: Response
): Promise<void> => {
  const token = readCookie(req, COOKIE_NAME);
  if (token) await Session.deleteOne({ tokenHash: sha256(token) });
  clearSessionCookie(res);
};

// Logout of every device (optionally keeping the one that is making the request)
export const revokeUserSessions = async (
  userId: string,
  exceptSessionId?: string
): Promise<void> => {
  await Session.deleteMany({
    user: userId,
    ...(exceptSessionId && { _id: { $ne: exceptSessionId } }),
  });
};

// ---------------------------------------------------------------------------
// Read the session of a request
// ---------------------------------------------------------------------------

export type SessionLookup =
  | { ok: true; userId: string; role: string; sessionId: string }
  | { ok: false; reason: "none" | "expired" | "user_missing" | "disabled" };

export const lookupSession = async (req: Request): Promise<SessionLookup> => {
  const token = readCookie(req, COOKIE_NAME);
  // A cookie of any other shape is not ours: do not even query the database
  if (!token || token.length < 20 || token.length > 200) {
    return { ok: false, reason: "none" };
  }

  const session = await Session.findOne({ tokenHash: sha256(token) });
  if (!session) return { ok: false, reason: "expired" };

  const now = Date.now();
  if (
    session.expiresAt.getTime() <= now ||
    session.absoluteExpiresAt.getTime() <= now
  ) {
    await Session.deleteOne({ _id: session._id });
    return { ok: false, reason: "expired" };
  }

  // The session is not enough: the user must STILL exist and be active, and the
  // role is always the CURRENT one from the database.
  const user = await User.findById(session.user).select("role isActive").lean();

  if (!user) {
    await Session.deleteOne({ _id: session._id });
    return { ok: false, reason: "user_missing" };
  }

  if (user.isActive === false) {
    await revokeUserSessions(String(user._id));
    return { ok: false, reason: "disabled" };
  }

  // Sliding idle window
  if (now - session.lastUsedAt.getTime() > TOUCH_EVERY_MS) {
    const nextExpiry = Math.min(
      now + IDLE_MS,
      session.absoluteExpiresAt.getTime()
    );
    await Session.updateOne(
      { _id: session._id },
      { lastUsedAt: new Date(now), expiresAt: new Date(nextExpiry) }
    ).catch((error) => console.error("Could not refresh a session:", error));
  }

  return {
    ok: true,
    userId: String(user._id),
    role: user.role,
    sessionId: String(session._id),
  };
};
