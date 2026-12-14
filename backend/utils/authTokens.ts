import crypto from "crypto";
import AuthToken, { type AuthTokenType } from "../models/AuthToken";
import { sha256 } from "./session";

const HOUR = 60 * 60 * 1000;

export const TOKEN_LIFETIME: Record<AuthTokenType, number> = {
  verify_email: 24 * HOUR,
  reset_password: 1 * HOUR,
  // The time to type the 6-digit code after the password was accepted
  two_factor: 5 * 60 * 1000,
};

// Creates a one-time secret for the user and returns it (only its hash is saved).
// An older link of the same kind stops working: only the newest one is valid.
export const issueAuthToken = async (
  userId: string,
  type: AuthTokenType,
  email: string
): Promise<string> => {
  const token = crypto.randomBytes(32).toString("base64url");

  await AuthToken.deleteMany({ user: userId, type });
  await AuthToken.create({
    tokenHash: sha256(token),
    user: userId,
    type,
    email,
    expiresAt: new Date(Date.now() + TOKEN_LIFETIME[type]),
  });

  return token;
};

// Uses the secret: it is deleted in the SAME database operation that reads it,
// so two requests can never use one link twice.
export const consumeAuthToken = async (
  token: string,
  type: AuthTokenType
): Promise<{ user: string; email: string } | null> => {
  const doc = await AuthToken.findOneAndDelete({
    tokenHash: sha256(token),
    type,
    expiresAt: { $gt: new Date() },
  }).lean();

  return doc ? { user: String(doc.user), email: doc.email } : null;
};
