import mongoose, { Document, Schema, Types } from "mongoose";
import {
  ORDER_STATUSES,
  type OrderActor,
  type OrderStatus,
} from "../utils/orderStatus";

export const DELIVERY_TYPES = ["office", "home"] as const;
export type DeliveryType = (typeof DELIVERY_TYPES)[number];

export interface IOrderItem {
  product: Types.ObjectId;
  sku: string;
  name: string;
  // The French / English names at the time of the order (empty = none)
  nameFr?: string;
  nameEn?: string;
  image: string | null;
  attributes: Record<string, string>;
  originalPrice: number;
  unitPrice: number;
  quantity: number;
  lineTotal: number;
}

export interface IOrderDelivery {
  fullName: string;
  phone: string;
  wilayaCode: number;
  wilayaNameFr: string;
  wilayaNameAr: string;
  communeId: number;
  communeNameFr: string;
  communeNameAr: string;
  type: DeliveryType;
  address: string;
  note: string;
}

export interface IStatusChange {
  status: OrderStatus;
  at: Date;
  by: OrderActor;
}

export interface ISellerOrderGroup {
  seller: Types.ObjectId;
  sellerName: string;
  items: IOrderItem[];
  subtotal: number;
  // OLD ORDERS ONLY: before the super admin became the only one to set delivery
  // prices, a seller could deliver himself at his own price (ownDelivery +
  // deliveryFee). New orders always have ownDelivery false and deliveryFee 0:
  // they pay ONE platform fee (see the order).
  ownDelivery: boolean;
  deliveryFee: number;
  status: OrderStatus;
  statusHistory: IStatusChange[];
}

export interface IOrder extends Document {
  orderNumber: string;
  customer: Types.ObjectId;
  sellerGroups: ISellerOrderGroup[];
  delivery: IOrderDelivery;
  paymentMethod: "cod";
  subtotal: number;
  // What the customer pays for delivery NOW: the platform fee (only while at
  // least one seller of the order is still active) + the old own-delivery fees
  // of the oldest orders
  deliveryFee: number;
  // The platform fee quoted at checkout. Missing on old orders: then their
  // `deliveryFee` was that fee.
  platformDeliveryFee?: number;
  total: number;
  createdAt: Date;
  updatedAt: Date;
  paymentStatus: "pending" | "paid";
  locale: "ar" | "fr" | "en";
  paymentCollectedAt?: Date | null;
  paymentCollectedBy?: Types.ObjectId | null;
  checkoutKey?: string;
  checkoutFingerprint?: string;
}

const orderItemSchema = new Schema<IOrderItem>(
  {
    product: { type: Schema.Types.ObjectId, ref: "Product", required: true },
    sku: { type: String, required: true },
    name: { type: String, required: true },
    nameFr: { type: String, default: "" },
    nameEn: { type: String, default: "" },
    image: { type: String, default: null },
    attributes: { type: Schema.Types.Mixed, default: {} },
    originalPrice: { type: Number, required: true, min: 0 },
    unitPrice: { type: Number, required: true, min: 0 },
    quantity: { type: Number, required: true, min: 1 },
    lineTotal: { type: Number, required: true, min: 0 },
  },
  { _id: false, minimize: false }
);

const statusChangeSchema = new Schema<IStatusChange>(
  {
    status: { type: String, enum: ORDER_STATUSES, required: true },
    at: { type: Date, required: true },
    by: {
      type: String,
      enum: ["customer", "seller", "super-admin"],
      required: true,
    },
  },
  { _id: false }
);

const sellerOrderGroupSchema = new Schema<ISellerOrderGroup>(
  {
    seller: { type: Schema.Types.ObjectId, ref: "User", required: true },
    sellerName: { type: String, required: true },
    items: {
      type: [orderItemSchema],
      validate: [
        (items: unknown[]) => items.length > 0,
        "Seller group has no items",
      ],
    },
    subtotal: { type: Number, required: true, min: 0 },
    ownDelivery: { type: Boolean, default: false },
    deliveryFee: { type: Number, default: 0, min: 0 },
    status: {
      type: String,
      enum: ORDER_STATUSES,
      default: "pending",
    },
    statusHistory: { type: [statusChangeSchema], default: [] },
  },
  { _id: true }
);

const deliverySchema = new Schema<IOrderDelivery>(
  {
    fullName: { type: String, required: true },
    phone: { type: String, required: true },
    wilayaCode: { type: Number, required: true },
    wilayaNameFr: { type: String, required: true },
    wilayaNameAr: { type: String, required: true },
    communeId: { type: Number, required: true },
    communeNameFr: { type: String, required: true },
    communeNameAr: { type: String, required: true },
    type: { type: String, enum: DELIVERY_TYPES, required: true },
    address: { type: String, default: "" },
    note: { type: String, default: "" },
  },
  { _id: false }
);

const orderSchema = new Schema<IOrder>(
  {
    orderNumber: { type: String, required: true, unique: true },
    customer: { type: Schema.Types.ObjectId, ref: "User", required: true },

    // One parent checkout; each seller manages only their own group.
    sellerGroups: {
      type: [sellerOrderGroupSchema],
      validate: [
        (groups: unknown[]) => groups.length > 0,
        "Order must contain at least one seller group",
      ],
    },

    // Delivery belongs to the parent checkout, never to individual sellers.
    delivery: { type: deliverySchema, required: true },
    paymentMethod: { type: String, enum: ["cod"], default: "cod" },
    paymentStatus: {
      type: String,
      enum: ["pending", "paid"],
      default: "pending",
    },
    locale: { type: String, enum: ["ar", "fr", "en"], default: "ar" },
    paymentCollectedAt: { type: Date, default: null },
    paymentCollectedBy: {
      type: Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },

    // Internal checkout protection. Never expose these fields to dashboard users.
    checkoutKey: { type: String, trim: true, select: false },
    checkoutFingerprint: { type: String, select: false },

    subtotal: { type: Number, required: true, min: 0 },
    deliveryFee: { type: Number, required: true, min: 0 },
    platformDeliveryFee: { type: Number, min: 0 },
    total: { type: Number, required: true, min: 0 },
  },
  { timestamps: true }
);

orderSchema.index(
  { customer: 1, checkoutKey: 1 },
  {
    unique: true,
    partialFilterExpression: {
      checkoutKey: { $type: "string" },
    },
    name: "uniq_customer_checkout_key",
  }
);

// Customer order history
orderSchema.index({ customer: 1, createdAt: -1 });

// Seller dashboard: find parent orders containing this seller's group
orderSchema.index({
  "sellerGroups.seller": 1,
  "sellerGroups.status": 1,
  createdAt: -1,
});

// Super-admin order dashboard
orderSchema.index({ createdAt: -1 });

const Order = mongoose.model<IOrder>("Order", orderSchema);

export default Order;
