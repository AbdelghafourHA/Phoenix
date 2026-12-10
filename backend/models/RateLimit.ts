import mongoose, { Schema } from "mongoose";

// Counters for the limits that protect login, registration, password reset...
// They live in MongoDB (not in the server's memory) so that a restart of the
// server (Render free plan restarts often) does not reset them, and so that
// they keep working if you ever run more than one server.
export interface IRateLimit {
  key: string; // SHA-256 of "name:value" (no emails stored in clear)
  count: number;
  resetAt: Date;
}

const rateLimitSchema = new Schema<IRateLimit>({
  key: { type: String, required: true, unique: true },
  count: { type: Number, required: true, default: 0 },
  resetAt: { type: Date, required: true },
});

// MongoDB removes the row by itself once the window is over
rateLimitSchema.index({ resetAt: 1 }, { expireAfterSeconds: 0 });

export default mongoose.model<IRateLimit>("RateLimit", rateLimitSchema);
