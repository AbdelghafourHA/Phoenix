import mongoose, { Schema, Types } from "mongoose";

// One row = one logged-in browser. The browser only holds a random secret
// (in an HttpOnly cookie); here we keep its SHA-256 hash, so even a leaked
// database cannot be used to log in as someone.
export interface ISession {
  tokenHash: string;
  user: Types.ObjectId;
  userAgent?: string;
  ip?: string;
  lastUsedAt: Date;
  // The session ends when it was idle for too long...
  expiresAt: Date;
  // ...or when it reached its maximum age, however active it was
  absoluteExpiresAt: Date;
  createdAt: Date;
}

const sessionSchema = new Schema<ISession>(
  {
    tokenHash: { type: String, required: true, unique: true },
    user: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    userAgent: { type: String, maxlength: 300 },
    ip: { type: String, maxlength: 64 },
    lastUsedAt: { type: Date, required: true },
    expiresAt: { type: Date, required: true },
    absoluteExpiresAt: { type: Date, required: true },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

// MongoDB removes the row by itself once expiresAt has passed
sessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export default mongoose.model<ISession>("Session", sessionSchema);
