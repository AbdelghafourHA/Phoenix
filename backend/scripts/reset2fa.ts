import "../config/env";
import mongoose from "mongoose";
import User from "../models/User";
import AuthToken from "../models/AuthToken";

// EMERGENCY ONLY: the admin lost the phone AND the backup codes.
// Turns two-factor login OFF for one account. Run from the backend folder, on
// a computer that can reach the database (MONGO_URI in your .env file):
//
//   npx ts-node-dev --transpile-only scripts/reset2fa.ts admin@example.com
//
// Then sign in with the password only, and turn two-factor on again in
// Settings with the new phone. Safe to run more than once.

const run = async () => {
  const email = String(process.argv[2] ?? "")
    .trim()
    .toLowerCase();
  if (!email) {
    console.error("Give the admin email:  scripts/reset2fa.ts admin@example.com");
    process.exit(1);
  }

  await mongoose.connect(process.env.MONGO_URI as string);

  const user = await User.findOne({ email }).select("_id role email");
  if (!user) {
    console.error(`No account with the email ${email}`);
  } else if (user.role !== "super-admin") {
    console.error("This account is not the admin: nothing changed.");
  } else {
    await User.updateOne(
      { _id: user._id },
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
    await AuthToken.deleteMany({ user: user._id, type: "two_factor" });
    console.log(`Two-factor login is now OFF for ${email}.`);
  }

  await mongoose.disconnect();
};

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
