import { Request, Response } from "express";
import { sendError } from "../middlewares/errorHandler";
import User from "../models/User";
import AuthToken from "../models/AuthToken";
import {
  destroyCurrentSession,
  clearSessionCookie,
  revokeUserSessions,
  sha256,
} from "../utils/session";
import { issueAuthToken, consumeAuthToken } from "../utils/authTokens";
import { passwordProblem } from "../utils/password";
import { addHit, getCount, sendTooMany, secondsLeft } from "../utils/rateLimit";
import {
  sendVerificationEmail,
  sendPasswordResetEmail,
  sendPasswordChangedEmail,
} from "../utils/authEmails";
import { runSafely } from "../utils/notify";
import { readLocale } from "../utils/orderNotifications";
import type { Lang } from "../utils/emailTemplates";

const HOUR = 60 * 60 * 1000;

// Everybody (customers, sellers, admin) reads the email in the language of the
// page they are on. The role is kept in the signature for the callers.
export const emailLang = (req: Request, _role: string): Lang =>
  readLocale(req.headers["x-locale"]);

const INVALID_LINK = "Invalid or expired link";

// Creates the link and sends the "confirm your email" message.
// Used after registering and by "resend".
export const sendVerificationFor = async (
  user: { _id: unknown; email: string; role: string },
  lang: Lang
): Promise<"sent" | "skipped" | "failed"> => {
  const token = await issueAuthToken(
    String(user._id),
    "verify_email",
    user.email
  );
  return sendVerificationEmail(user.email, lang, token);
};

// POST /auth/logout: ends THIS browser's session (works even if it already expired)
export const logout = async (req: Request, res: Response): Promise<void> => {
  try {
    await destroyCurrentSession(req, res);
    res.status(200).json({ status: "success", message: "Logged out" });
  } catch (error) {
    sendError(res, error);
  }
};

// POST /auth/logout-all: ends every session of the user (all his devices)
export const logoutAll = async (req: Request, res: Response): Promise<void> => {
  try {
    await revokeUserSessions((req as any).user.id);
    clearSessionCookie(res);
    res
      .status(200)
      .json({ status: "success", message: "Logged out from all devices" });
  } catch (error) {
    sendError(res, error);
  }
};

// POST /auth/verify-email  { token }
export const verifyEmail = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const found = await consumeAuthToken(req.body.token, "verify_email");
    if (!found) {
      res.status(400).json({ status: "error", message: INVALID_LINK });
      return;
    }

    const user = await User.findById(found.user).select("email emailVerified");
    // The link only counts for the address it was sent to
    if (!user || user.email !== found.email) {
      res.status(400).json({ status: "error", message: INVALID_LINK });
      return;
    }

    if (user.emailVerified === false) {
      user.emailVerified = true;
      user.emailVerifiedAt = new Date();
      await user.save();
    }

    res
      .status(200)
      .json({ status: "success", message: "Email verified successfully" });
  } catch (error) {
    sendError(res, error);
  }
};

// POST /auth/resend-verification (logged in)
export const resendVerification = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const userId = (req as any).user.id as string;
    const user = await User.findById(userId).select("email role emailVerified");

    if (!user) {
      res.status(401).json({
        status: "error",
        message: "Not authorized, user no longer exists",
      });
      return;
    }

    if (user.emailVerified !== false) {
      res.status(200).json({
        status: "success",
        message: "Email already verified",
        data: { alreadyVerified: true },
      });
      return;
    }

    const result = await sendVerificationFor(user, emailLang(req, user.role));
    if (result === "failed") {
      res.status(503).json({
        status: "error",
        message: "Could not send the email. Please try again later",
      });
      return;
    }

    res
      .status(200)
      .json({ status: "success", message: "Verification email sent" });
  } catch (error) {
    sendError(res, error);
  }
};

// The same answer for every email, so nobody can find out who has an account
const FORGOT_ANSWER = {
  status: "success",
  message:
    "If this email belongs to an account, a link to reset the password was sent to it",
};

// POST /auth/forgot-password  { email }
export const forgotPassword = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const email: string = req.body.email;

    // Per address: three emails an hour at most (nobody can flood a mailbox).
    // Over the limit we still answer the same, and just do not send.
    const sent = await addHit("forgot-email", email, HOUR);
    const allowed = sent <= 3;

    if (allowed) {
      const user = await User.findOne({ email }).select("email role isActive");
      if (user && user.isActive !== false) {
        const lang = emailLang(req, user.role);
        // In the background: the answer takes the same time for every email
        runSafely("forgot password", async () => {
          const token = await issueAuthToken(
            String(user._id),
            "reset_password",
            user.email
          );
          await sendPasswordResetEmail(user.email, lang, token);
        });
      }
    }

    res.status(200).json(FORGOT_ANSWER);
  } catch (error) {
    sendError(res, error);
  }
};

// POST /auth/reset-password  { token, password }
export const resetPassword = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const { token, password } = req.body as { token: string; password: string };

    // Look at the link WITHOUT using it, so a weak password does not burn it
    const pending = await AuthToken.findOne({
      tokenHash: sha256(token),
      type: "reset_password",
      expiresAt: { $gt: new Date() },
    }).lean();

    if (!pending) {
      res.status(400).json({ status: "error", message: INVALID_LINK });
      return;
    }

    const account = await User.findById(pending.user).select("name email");
    if (!account || account.email !== pending.email) {
      res.status(400).json({ status: "error", message: INVALID_LINK });
      return;
    }

    const problem = passwordProblem(password, {
      email: account.email,
      name: account.name,
    });
    if (problem) {
      res.status(400).json({ status: "error", message: problem });
      return;
    }

    // Now the link is used up (atomic: a second request with it fails here)
    const used = await consumeAuthToken(token, "reset_password");
    if (!used) {
      res.status(400).json({ status: "error", message: INVALID_LINK });
      return;
    }

    const user = await User.findById(used.user).select("+password");
    if (!user || user.email !== used.email) {
      res.status(400).json({ status: "error", message: INVALID_LINK });
      return;
    }

    user.password = password; // hashed by the pre("save") hook
    // He received the link in his mailbox: that proves the address is his
    if (user.emailVerified === false) {
      user.emailVerified = true;
      user.emailVerifiedAt = new Date();
    }
    await user.save();

    // Whoever knew the old password (or stole a session) is logged out everywhere,
    // and any other reset link still around is cancelled
    await revokeUserSessions(String(user._id));
    await AuthToken.deleteMany({ user: user._id, type: "reset_password" });
    clearSessionCookie(res);

    const lang = emailLang(req, user.role);
    runSafely("password changed email", async () => {
      await sendPasswordChangedEmail(user.email, lang);
    });

    res.status(200).json({
      status: "success",
      message: "Password reset successfully. You can now log in",
    });
  } catch (error) {
    sendError(res, error);
  }
};

// Used by the profile page: a wrong "current password" is counted, so a stolen
// session cannot be used to guess the password.
export const PASSWORD_CHANGE_LIMIT = 5;
export const PASSWORD_CHANGE_WINDOW = 15 * 60 * 1000;

export const passwordChangeBlocked = async (
  userId: string,
  res: Response
): Promise<boolean> => {
  const count = await getCount("pwchange-user", userId);
  if (count < PASSWORD_CHANGE_LIMIT) return false;
  sendTooMany(
    res,
    "Too many attempts, please try again in 15 minutes",
    await secondsLeft("pwchange-user", userId)
  );
  return true;
};
