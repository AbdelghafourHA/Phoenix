import mongoose, { Document, Schema, Types } from "mongoose";

// Where ONE seller delivers (a restaurant: a few communes; a shop: everywhere).
// A seller with no document delivers everywhere the super admin delivers, at
// the platform prices: nothing changes until he edits his coverage.
//
// How a commune is decided (the most specific rule wins):
//   1. the commune's own rule      (coverage[].communes[])
//   2. the wilaya's rule           (coverage[].enabled, when not null)
//   3. the seller's default        (defaultEnabled)
// The home price works the same way: commune price, then wilaya price, then
// NOTHING (= the platform's price of the wilaya, shared by every seller who
// uses it). A seller price means "I deliver this myself": it is added to the
// order as a separate fee.

export interface ICommuneRule {
  communeId: number;
  enabled: boolean;
  homePrice: number | null;
}

export interface IWilayaRule {
  wilayaCode: number;
  // null = no rule for the whole wilaya: follow the seller's default
  enabled: boolean | null;
  homePrice: number | null;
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
    homePrice: { type: Number, default: null, min: 0, max: 1000000 },
  },
  { _id: false }
);

const wilayaRuleSchema = new Schema<IWilayaRule>(
  {
    wilayaCode: { type: Number, required: true, min: 1, max: 99 },
    enabled: { type: Boolean, default: null },
    homePrice: { type: Number, default: null, min: 0, max: 1000000 },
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
