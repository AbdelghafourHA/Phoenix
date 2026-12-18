import mongoose, { Document, Schema } from "mongoose";

// Delivery settings of ONE wilaya. The names and communes come from
// data/willaya.json: here we only keep what the super admin controls.
// A wilaya with no document yet is simply "not active".
//
// The super admin is the ONLY one who sets delivery prices. Every commune of
// the wilaya uses the wilaya's home price, unless he gave that commune a price
// of its own (communePrices). Sellers never touch prices.
export interface ICommunePrice {
  communeId: number;
  homePrice: number;
}

export interface IShippingZone extends Document {
  wilayaCode: number;
  officePrice: number; // التوصيل للمكتب
  homePrice: number; // التوصيل للمنزل (default for every commune)
  // Communes whose home price differs from the wilaya's
  communePrices: ICommunePrice[];
  isActive: boolean;
}

const communePriceSchema = new Schema<ICommunePrice>(
  {
    communeId: { type: Number, required: true, min: 0 },
    homePrice: { type: Number, required: true, min: 0, max: 1000000 },
  },
  { _id: false }
);

const shippingZoneSchema = new Schema<IShippingZone>(
  {
    wilayaCode: {
      type: Number,
      required: true,
      unique: true,
      min: 1,
    },
    officePrice: { type: Number, required: true, min: 0, default: 0 },
    homePrice: { type: Number, required: true, min: 0, default: 0 },
    communePrices: { type: [communePriceSchema], default: [] },
    isActive: { type: Boolean, default: false },
  },
  { timestamps: true }
);

const ShippingZone = mongoose.model<IShippingZone>(
  "ShippingZone",
  shippingZoneSchema
);

export default ShippingZone;
