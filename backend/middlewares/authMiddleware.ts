import { Request, Response, NextFunction } from "express";
import jwt from "jsonwebtoken";
import User from "../models/User";

// Define the shape of the decoded JWT payload
interface JwtPayload {
  id: string;
  role: "customer" | "seller" | "super-admin";
}

// Extend Express Request to include our user
export interface AuthRequest extends Request {
  user?: JwtPayload;
}

// 1. Middleware to protect routes (Verify Token)
export const protect = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  let token;

  // Check if token exists in the Authorization header
  // Format expected: "Bearer <token>"
  if (
    req.headers.authorization &&
    req.headers.authorization.startsWith("Bearer")
  ) {
    token = req.headers.authorization.split(" ")[1];
  }

  if (!token) {
    res
      .status(401)
      .json({ status: "error", message: "Not authorized, no token provided" });
    return;
  }

  try {
    // Verify the token using the secret key
    const decoded = jwt.verify(
      token,
      process.env.JWT_SECRET as string
    ) as JwtPayload;

    // A valid token is not enough: the user must STILL exist in the database.
    // We also take the CURRENT role from the database, so a deleted seller
    // is locked out immediately and role changes apply right away.
    const currentUser = await User.findById(decoded.id)
      .select("role isActive")
      .lean();

    if (!currentUser) {
      res.status(401).json({
        status: "error",
        message: "Not authorized, user no longer exists",
      });
      return;
    }

    // A disabled account is locked out at once, even with a valid token
    if (currentUser.isActive === false) {
      res.status(401).json({
        status: "error",
        message: "Your account has been disabled",
      });
      return;
    }

    // Attach the user payload to the request object
    req.user = { id: decoded.id, role: currentUser.role };

    // Move to the next middleware or controller
    next();
  } catch (error: any) {
    // Handle specific JWT errors (Expired or Invalid)
    if (error.name === "TokenExpiredError") {
      res
        .status(401)
        .json({ status: "error", message: "Not authorized, token expired" });
      return;
    }
    res
      .status(401)
      .json({ status: "error", message: "Not authorized, token failed" });
  }
};

// 2. Middleware to restrict access based on role (Keep this exactly as it was)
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
// If a valid token is sent, req.user is filled in. If there is no token
// (or it is expired/invalid), the request simply continues as a guest.
// Used on public routes that show more to the owner/admin than to guests.
export const optionalAuth = async (
  req: AuthRequest,
  _res: Response,
  next: NextFunction
): Promise<void> => {
  const header = req.headers.authorization;

  if (header && header.startsWith("Bearer")) {
    try {
      const token = header.split(" ")[1];
      const decoded = jwt.verify(
        token,
        process.env.JWT_SECRET as string
      ) as JwtPayload;

      // Same rule as `protect`: the user must still exist (current role from DB)
      const currentUser = await User.findById(decoded.id)
        .select("role isActive")
        .lean();
      if (currentUser && currentUser.isActive !== false) {
        req.user = { id: decoded.id, role: currentUser.role };
      }
    } catch {
      // Invalid or expired token: treat the visitor as a guest
    }
  }

  next();
};
