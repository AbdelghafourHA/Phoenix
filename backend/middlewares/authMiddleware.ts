import { Request, Response, NextFunction } from "express";
import { lookupSession, clearSessionCookie } from "../utils/session";

// What the rest of the API sees on a logged-in request
interface RequestUser {
  id: string;
  role: "customer" | "seller" | "super-admin";
}

// Extend Express Request to include our user
export interface AuthRequest extends Request {
  user?: RequestUser;
  // The session of THIS request (used to keep it when logging out other devices)
  sessionId?: string;
}

// The messages keep the same wording as before the move to sessions: the
// frontend (lib/api-messages.ts) already translates them.
const MESSAGES = {
  none: "Not authorized, no token provided",
  expired: "Not authorized, token expired",
  user_missing: "Not authorized, user no longer exists",
  disabled: "Your account has been disabled",
} as const;

// 1. Protects a route: the request must carry a valid session cookie
export const protect = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const found = await lookupSession(req);

    if (!found.ok) {
      // A cookie that no longer works is removed from the browser
      if (found.reason !== "none") clearSessionCookie(res);
      res
        .status(401)
        .json({ status: "error", message: MESSAGES[found.reason] });
      return;
    }

    req.user = { id: found.userId, role: found.role as RequestUser["role"] };
    req.sessionId = found.sessionId;
    next();
  } catch (error) {
    console.error("Session check failed:", error);
    res
      .status(500)
      .json({ status: "error", message: "Server Error" });
  }
};

// 2. Restricts access based on role
export const restrictTo = (...roles: string[]) => {
  return (req: AuthRequest, res: Response, next: NextFunction): void => {
    if (!req.user || !roles.includes(req.user.role)) {
      res.status(403).json({
        status: "error",
        message: "You do not have permission to perform this action",
      });
      return;
    }
    next();
  };
};

// 3. Like `protect`, but it NEVER blocks the request.
// With a valid session req.user is filled in; otherwise the visitor is a guest.
// Used on public routes that show more to the owner/admin than to guests.
export const optionalAuth = async (
  req: AuthRequest,
  _res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const found = await lookupSession(req);
    if (found.ok) {
      req.user = { id: found.userId, role: found.role as RequestUser["role"] };
      req.sessionId = found.sessionId;
    }
  } catch {
    // A problem while checking: treat the visitor as a guest
  }
  next();
};
