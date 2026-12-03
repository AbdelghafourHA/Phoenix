import mongoose, { Document, Schema } from "mongoose";

// Delivery settings of ONE wilaya. The names and communes come from
// data/willaya.json: here we only keep what the super admin controls.
// A wilaya with no document yet is simply "not active".
export interface IShippingZone extends Document {
  wilayaCode: number;
  officePrice: number; // التوصيل للمكتب
  homePrice: number; // التوصيل للمنزل
  isActive: boolean;
}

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
    isActive: { type: Boolean, default: false },
  },
  { timestamps: true }
);

const ShippingZone = mongoose.model<IShippingZone>(
  "ShippingZone",
  shippingZoneSchema
);

export default ShippingZone;
