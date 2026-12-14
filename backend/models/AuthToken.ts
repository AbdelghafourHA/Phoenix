import mongoose, { Schema, Types } from "mongoose";

// One-time secrets: the links sent by email ("verify your email", "reset your
// password") and the short "second step" of a two-factor login.
// Only the SHA-256 hash of the secret is stored.
export type AuthTokenType = "verify_email" | "reset_password" | "two_factor";

export interface IAuthToken {
  tokenHash: string;
  user: Types.ObjectId;
  type: AuthTokenType;
  // The address the link was sent to. If the email changes later, the link dies.
  email: string;
  expiresAt: Date;
}

const authTokenSchema = new Schema<IAuthToken>(
  {
    tokenHash: { type: String, required: true, unique: true },
    user: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    type: {
      type: String,
      enum: ["verify_email", "reset_password", "two_factor"],
      required: true,
    },
    email: { type: String, required: true },
    expiresAt: { type: Date, required: true },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

authTokenSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export default mongoose.model<IAuthToken>("AuthToken", authTokenSchema);
