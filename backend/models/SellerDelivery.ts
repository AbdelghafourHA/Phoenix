import mongoose, { Document, Schema, Types } from "mongoose";

// Where ONE seller delivers (a restaurant: a few communes; a shop: everywhere).
// A seller with no document delivers everywhere the super admin delivers:
// nothing changes until he edits his coverage.
//
// A seller only switches places ON or OFF. He never sets a price: delivery
// prices belong to the super admin (see models/ShippingZone.ts), and the
// customer pays ONE delivery fee per order, whatever the number of sellers.
//
// How a commune is decided (the most specific rule wins):
//   1. the commune's own rule      (coverage[].communes[])
//   2. the wilaya's rule           (coverage[].enabled, when not null)
//   3. the seller's default        (defaultEnabled)

export interface ICommuneRule {
  communeId: number;
  enabled: boolean;
}

export interface IWilayaRule {
  wilayaCode: number;
  // null = no rule for the whole wilaya: follow the seller's default
  enabled: boolean | null;
  communes: ICommuneRule[];
}

export interface ISellerDelivery extends Document {
  seller: Types.ObjectId;
  // true  = delivers everywhere unless a rule says no
  // false = delivers only where a rule says yes
  defaultEnabled: boolean;
  // Office (stop-desk) delivery goes through the carrier: a restaurant cannot use it
  officeEnabled: boolean;
  coverage: IWilayaRule[];
}

const communeRuleSchema = new Schema<ICommuneRule>(
  {
    communeId: { type: Number, required: true, min: 0 },
    enabled: { type: Boolean, required: true },
  },
  { _id: false }
);

const wilayaRuleSchema = new Schema<IWilayaRule>(
  {
    wilayaCode: { type: Number, required: true, min: 1, max: 99 },
    enabled: { type: Boolean, default: null },
    communes: { type: [communeRuleSchema], default: [] },
  },
  { _id: false }
);

const sellerDeliverySchema = new Schema<ISellerDelivery>(
  {
    seller: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
      unique: true,
    },
    defaultEnabled: { type: Boolean, default: true },
    officeEnabled: { type: Boolean, default: true },
    coverage: { type: [wilayaRuleSchema], default: [] },
  },
  { timestamps: true, minimize: false }
);

const SellerDelivery = mongoose.model<ISellerDelivery>(
  "SellerDelivery",
  sellerDeliverySchema
);

export default SellerDelivery;
