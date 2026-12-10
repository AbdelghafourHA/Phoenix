import mongoose, { Schema, Types } from "mongoose";

// One-time links sent by email: "verify your email" and "reset your password".
// Only the SHA-256 hash of the secret is stored.
export type AuthTokenType = "verify_email" | "reset_password";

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
      enum: ["verify_email", "reset_password"],
      required: true,
    },
    email: { type: String, required: true },
    expiresAt: { type: Date, required: true },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

authTokenSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export default mongoose.model<IAuthToken>("AuthToken", authTokenSchema);
