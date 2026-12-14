import { Response } from "express";
import { sendError } from "../middlewares/errorHandler";
import type { AuthRequest } from "../middlewares/authMiddleware";
import User from "../models/User";
import { revokeUserSessions } from "../utils/session";
import {
  addHit,
  getCount,
  clearHits,
  sendTooMany,
  secondsLeft,
} from "../utils/rateLimit";
import {
  encryptSecret,
  decryptSecret,
  generateSecret,
  generateBackupCodes,
  hashBackupCode,
  otpauthUrl,
  verifyTotp,
  twoFactorKeyReady,
} from "../utils/twoFactor";
import { checkSecondFactor } from "../utils/twoFactorCheck";

// Settings of the two-factor login (admin only; the routes check the role).
//
// Every action that changes it asks for the password (and a code when it is
// already on), because a stolen open session must not be enough to turn it off.
// A wrong password or code answers 400, NEVER 401: the website logs the person
// out on any 401.

const LIMIT = 5;
const WINDOW_MS = 15 * 60 * 1000;
const COUNTER = "twofactor-manage-user";

const BAD_CODE = "Invalid verification code";
const WRONG_PASSWORD = "Current password is incorrect";

// Too many wrong passwords/codes in these settings? Answer 429 and stop.
const blocked = async (userId: string, res: Response): Promise<boolean> => {
  if ((await getCount(COUNTER, userId)) < LIMIT) return false;
  sendTooMany(
    res,
    "Too many attempts, please try again in 15 minutes",
    await secondsLeft(COUNTER, userId)
  );
  return true;
};

const wrong = async (
  userId: string,
  res: Response,
  message: string
): Promise<void> => {
  await addHit(COUNTER, userId, WINDOW_MS);
  res.status(400).json({ status: "error", message });
};

const notReady = (res: Response): void => {
  res.status(503).json({
    status: "error",
    message: "Two-factor login is not set up on the server yet",
  });
};

// GET /auth/2fa/status
export const getTwoFactorStatus = async (
  req: AuthRequest,
  res: Response
): Promise<void> => {
  try {
    const user = await User.findById(req.user?.id).select(
      "twoFactor.enabled +twoFactor.backupCodes"
    );
    res.status(200).json({
      status: "success",
      data: {
        enabled: user?.twoFactor?.enabled === true,
        backupCodesLeft: user?.twoFactor?.backupCodes?.length ?? 0,
        // false = the server has no TWO_FACTOR_KEY, so it cannot be turned on
        available: twoFactorKeyReady(),
      },
    });
  } catch (error) {
    sendError(res, error);
  }
};

// POST /auth/2fa/setup { password }
// Makes a new key (not active yet) and returns it for the authenticator app.
export const setupTwoFactor = async (
  req: AuthRequest,
  res: Response
): Promise<void> => {
  try {
    const userId = String(req.user?.id);
    if (!twoFactorKeyReady()) return notReady(res);
    if (await blocked(userId, res)) return;

    const user = await User.findById(userId).select(
      "+password email twoFactor.enabled"
    );
    if (!user) {
      res.status(400).json({ status: "error", message: WRONG_PASSWORD });
      return;
    }
    if (user.twoFactor?.enabled === true) {
      res.status(400).json({
        status: "error",
        message: "Two-factor login is already turned on",
      });
      return;
    }
    if (!(await user.comparePassword(String(req.body.password)))) {
      return wrong(userId, res, WRONG_PASSWORD);
    }

    const secret = generateSecret();
    await User.updateOne(
      { _id: user._id },
      { $set: { "twoFactor.pendingSecret": encryptSecret(secret) } }
    );

    res.status(200).json({
      status: "success",
      data: { secret, otpauthUrl: otpauthUrl(secret, user.email) },
    });
  } catch (error) {
    sendError(res, error);
  }
};

// POST /auth/2fa/enable { code }
// The first code from the app proves the key was copied right. Only then it is
// turned on, and the backup codes are shown (this one time).
export const enableTwoFactor = async (
  req: AuthRequest,
  res: Response
): Promise<void> => {
  try {
    const userId = String(req.user?.id);
    if (!twoFactorKeyReady()) return notReady(res);
    if (await blocked(userId, res)) return;

    const user = await User.findById(userId).select(
      "twoFactor.enabled +twoFactor.pendingSecret"
    );
    if (!user || user.twoFactor?.enabled === true) {
      res.status(400).json({
        status: "error",
        message: "Two-factor login is already turned on",
      });
      return;
    }

    const pending = user.twoFactor?.pendingSecret;
    const secret = pending ? decryptSecret(pending) : null;
    if (!pending || !secret) {
      res.status(400).json({
        status: "error",
        message: "The setup expired, please start again",
      });
      return;
    }

    const step = verifyTotp(secret, String(req.body.code), 0);
    if (step === null) return wrong(userId, res, BAD_CODE);

    const backupCodes = generateBackupCodes();
    // Only if it is still off and still the same key (two tabs at once)
    const done = await User.updateOne(
      {
        _id: user._id,
        "twoFactor.enabled": { $ne: true },
        "twoFactor.pendingSecret": pending,
      },
      {
        $set: {
          "twoFactor.enabled": true,
          "twoFactor.secret": pending,
          "twoFactor.backupCodes": backupCodes.map(hashBackupCode),
          // The code just typed cannot be used again to log in
          "twoFactor.lastStep": step,
          "twoFactor.enabledAt": new Date(),
        },
        $unset: { "twoFactor.pendingSecret": "" },
      }
    );
    if (done.modifiedCount !== 1) {
      res.status(400).json({
        status: "error",
        message: "The setup expired, please start again",
      });
      return;
    }

    await clearHits(COUNTER, userId);
    // Other devices were signed in WITHOUT the second step: sign them out.
    // This browser stays signed in.
    await revokeUserSessions(userId, req.sessionId);

    res.status(200).json({
      status: "success",
      message: "Two-factor login is on",
      data: { backupCodes },
    });
  } catch (error) {
    sendError(res, error);
  }
};

// Password + code, for the actions below. Answers the request itself when
// something is wrong and returns false.
const confirmIdentity = async (
  req: AuthRequest,
  res: Response
): Promise<boolean> => {
  const userId = String(req.user?.id);
  if (await blocked(userId, res)) return false;

  const user = await User.findById(userId).select(
    "+password twoFactor.enabled"
  );
  if (!user || user.twoFactor?.enabled !== true) {
    res.status(400).json({
      status: "error",
      message: "Two-factor login is not turned on",
    });
    return false;
  }
  if (!(await user.comparePassword(String(req.body.password)))) {
    await wrong(userId, res, WRONG_PASSWORD);
    return false;
  }

  const result = await checkSecondFactor(userId, req.body.code);
  if (result === "unavailable") {
    res.status(400).json({
      status: "error",
      message:
        "The authenticator code cannot be checked right now, use a backup code",
    });
    return false;
  }
  if (result === "wrong") {
    await wrong(userId, res, BAD_CODE);
    return false;
  }
  await clearHits(COUNTER, userId);
  return true;
};

// POST /auth/2fa/disable { password, code }
export const disableTwoFactor = async (
  req: AuthRequest,
  res: Response
): Promise<void> => {
  try {
    if (!(await confirmIdentity(req, res))) return;

    await User.updateOne(
      { _id: req.user?.id },
      {
        $set: { "twoFactor.enabled": false },
        $unset: {
          "twoFactor.secret": "",
          "twoFactor.pendingSecret": "",
          "twoFactor.backupCodes": "",
          "twoFactor.lastStep": "",
          "twoFactor.enabledAt": "",
        },
      }
    );

    res
      .status(200)
      .json({ status: "success", message: "Two-factor login is off" });
  } catch (error) {
    sendError(res, error);
  }
};

// POST /auth/2fa/backup-codes { password, code }
// New backup codes; the old ones stop working.
export const regenerateBackupCodes = async (
  req: AuthRequest,
  res: Response
): Promise<void> => {
  try {
    if (!(await confirmIdentity(req, res))) return;

    const backupCodes = generateBackupCodes();
    await User.updateOne(
      { _id: req.user?.id, "twoFactor.enabled": true },
      { $set: { "twoFactor.backupCodes": backupCodes.map(hashBackupCode) } }
    );

    res.status(200).json({
      status: "success",
      message: "New backup codes created",
      data: { backupCodes },
    });
  } catch (error) {
    sendError(res, error);
  }
};
