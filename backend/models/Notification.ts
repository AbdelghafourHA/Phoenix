import mongoose, { Document, Schema, Types } from "mongoose";

// Every kind of notification the platform sends.
// The TEXT is not stored: the frontend builds it from `type` + `params` in the
// language of the screen (so a customer who switches language reads it in the
// new language, and old notifications never contain stale wording).
export const NOTIFICATION_TYPES = [
  // customer
  "order_placed",
  "order_status",
  // seller
  "seller_new_order",
  "seller_order_cancelled",
  "stock_low",
  "stock_out",
  "seller_new_review",
  "account_disabled",
  "account_enabled",
  // admin
  "email_failed",
] as const;

export type NotificationType = (typeof NOTIFICATION_TYPES)[number];

// Small, flat values only (order number, product name, a count...)
export type NotificationParams = Record<string, string | number>;

// Notifications older than this are deleted automatically by MongoDB
export const NOTIFICATION_TTL_DAYS = 60;

export interface INotification extends Document {
  user: Types.ObjectId;
  type: NotificationType;
  params: NotificationParams;
  // Where a click goes, WITHOUT the language prefix: "/profile/orders"
  link: string;
  readAt: Date | null;
  createdAt: Date;
}

const notificationSchema = new Schema<INotification>(
  {
    user: { type: Schema.Types.ObjectId, ref: "User", required: true },
    type: { type: String, enum: NOTIFICATION_TYPES, required: true },
    params: { type: Schema.Types.Mixed, default: {} },
    link: { type: String, default: "" },
    readAt: { type: Date, default: null },
  },
  { timestamps: { createdAt: true, updatedAt: false }, minimize: false }
);

// The bell: newest first, and the unread counter
notificationSchema.index({ user: 1, createdAt: -1 });
notificationSchema.index({ user: 1, readAt: 1 });

// Automatic cleanup
notificationSchema.index(
  { createdAt: 1 },
  { expireAfterSeconds: NOTIFICATION_TTL_DAYS * 24 * 60 * 60 }
);

const Notification = mongoose.model<INotification>(
  "Notification",
  notificationSchema
);

export default Notification;
