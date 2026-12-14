import User from "../models/User";
import {
  decryptSecret,
  hashBackupCode,
  looksLikeBackupCode,
  looksLikeTotpCode,
  verifyTotp,
} from "./twoFactor";

// Checks the "second step" code of an account that has two-factor turned on.
// Used by the login AND by the settings (turn off, new backup codes), so the
// rules are the same everywhere:
//   ok          the code from the app was right (and is now used up)
//   ok-backup   a backup code was right (and is now used up)
//   wrong       the code is wrong, already used, or has a wrong shape
//   unavailable the app code cannot be checked right now (the server key is
//               missing or changed). A backup code still works.
export type SecondFactorResult = "ok" | "ok-backup" | "wrong" | "unavailable";

export const checkSecondFactor = async (
  userId: string,
  code: unknown
): Promise<SecondFactorResult> => {
  const typed = typeof code === "string" ? code : "";

  const user = await User.findById(userId).select(
    "twoFactor.enabled +twoFactor.secret +twoFactor.backupCodes +twoFactor.lastStep"
  );
  if (!user || user.twoFactor?.enabled !== true) return "wrong";

  // ----- a 6-digit code from the authenticator app
  if (looksLikeTotpCode(typed)) {
    const stored = user.twoFactor?.secret;
    const secret = stored ? decryptSecret(stored) : null;
    if (!secret) return "unavailable";

    const step = verifyTotp(secret, typed, user.twoFactor?.lastStep ?? 0);
    if (step === null) return "wrong";

    // Remember the step in ONE atomic operation that only succeeds if no
    // newer step was saved meanwhile: two requests with the same code can
    // never both pass.
    const saved = await User.updateOne(
      { _id: user._id, "twoFactor.lastStep": { $not: { $gte: step } } },
      { $set: { "twoFactor.lastStep": step } }
    );
    return saved.modifiedCount === 1 ? "ok" : "wrong";
  }

  // ----- a backup code (works once)
  if (looksLikeBackupCode(typed)) {
    const hash = hashBackupCode(typed);
    if (!(user.twoFactor?.backupCodes ?? []).includes(hash)) return "wrong";

    // Atomic: the code is removed in the same operation that finds it
    const used = await User.updateOne(
      { _id: user._id, "twoFactor.backupCodes": hash },
      { $pull: { "twoFactor.backupCodes": hash } }
    );
    return used.modifiedCount === 1 ? "ok-backup" : "wrong";
  }

  return "wrong";
};
