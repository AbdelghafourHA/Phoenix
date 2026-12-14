import mongoose, { Document, Schema } from "mongoose";
import bcrypt from "bcryptjs";

export interface IUser extends Document {
  name: string;
  email: string;
  password?: string;
  image?: string;
  role: "customer" | "seller" | "super-admin";
  isFeatured: boolean;
  // false = disabled: cannot log in and cannot sell. Missing counts as active.
  isActive: boolean;
  // false = the person has not confirmed the email yet. Missing counts as
  // verified: accounts created before email verification existed keep working.
  emailVerified?: boolean;
  emailVerifiedAt?: Date;
  // The language of the screen the person used last (sellers and admins):
  // their emails are written in it. Missing = Arabic.
  locale?: "ar" | "fr" | "en";
  // Two-factor login (authenticator app). Only the admin can turn it on.
  // Missing = off. Every secret field is hidden unless asked for with +path.
  twoFactor?: {
    enabled?: boolean;
    secret?: string; // the authenticator key, locked with TWO_FACTOR_KEY
    pendingSecret?: string; // the key shown during setup, not active yet
    backupCodes?: string[]; // SHA-256 of the unused one-time backup codes
    lastStep?: number; // last 30-second step accepted (a code works once)
    enabledAt?: Date;
  };
  comparePassword(candidatePassword: string): Promise<boolean>;
}

const userSchema = new Schema<IUser>(
  {
    name: {
      type: String,
      required: [true, "Name is required"],
      trim: true,
    },
    email: {
      type: String,
      required: [true, "Email is required"],
      unique: true,
      lowercase: true,
      trim: true,
    },
    password: {
      type: String,
      required: [true, "Password is required"],
      minlength: [8, "Password must be at least 8 characters"],
      select: false,
    },
    image: { type: String, default: "" },
    role: {
      type: String,
      enum: ["customer", "seller", "super-admin"],
      default: "customer",
    },
    isFeatured: {
      type: Boolean,
      default: false,
      index: true,
    },
    // Accounts with orders are DISABLED, not deleted
    isActive: {
      type: Boolean,
      default: true,
    },
    // No default on purpose: only an explicit `false` means "not verified yet"
    emailVerified: { type: Boolean },
    emailVerifiedAt: { type: Date },
    locale: { type: String, enum: ["ar", "fr", "en"] },
    twoFactor: {
      enabled: { type: Boolean },
      secret: { type: String, select: false },
      pendingSecret: { type: String, select: false },
      // default undefined: other accounts do not get an empty list stored
      backupCodes: { type: [String], select: false, default: undefined },
      lastStep: { type: Number, select: false },
      enabledAt: { type: Date },
    },
  },
  { timestamps: true }
);

userSchema.pre("save", async function () {
  if (!this.isModified("password")) return;
  const salt = await bcrypt.genSalt(10);
  this.password = await bcrypt.hash(this.password as string, salt);
});

userSchema.methods.comparePassword = async function (
  candidatePassword: string
): Promise<boolean> {
  return await bcrypt.compare(candidatePassword, this.password as string);
};

const User = mongoose.model<IUser>("User", userSchema);

export default User;
