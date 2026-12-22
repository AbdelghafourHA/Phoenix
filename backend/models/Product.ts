import mongoose, { Document, Schema } from "mongoose";
import { buildSearchKey } from "../utils/searchText";

// 1. Interfaces
export interface IVariant {
  sku: string;
  attributes: { [key: string]: string };
  price: number;
  stock: number;
  images?: string[];
}

export interface IDiscount {
  type: "percentage" | "fixed";
  value: number;
  startsAt?: Date | null;
  endsAt?: Date | null;
}

// One optional presentation video per product (stored on Cloudinary)
export interface IProductVideo {
  url: string;
  // Read from Cloudinary when the product is saved (never trusted from the client)
  duration: number; // seconds
  bytes: number;
}

export interface IProduct extends Document {
  // The main name (the language the seller writes it in, usually Arabic)
  name: string;
  // Optional translations of the name, like the description
  nameTranslations?: { fr?: string; en?: string };
  description: { ar: string; fr?: string; en?: string };
  category: mongoose.Types.ObjectId;
  subCategory?: mongoose.Types.ObjectId | null;
  audience?: "men" | "women" | "kids" | "unisex" | null;
  brand?: string;
  // Normalized text used by the search (see utils/searchText.ts). Never sent to clients.
  searchKey?: string;
  images: string[];
  video?: IProductVideo | null;
  basePrice: number;
  discount?: IDiscount | null;
  sellerId: mongoose.Types.ObjectId;
  options: { name: string; values: string[] }[];
  variants: IVariant[];
  status: "active" | "draft" | "out_of_stock";
  isFeatured: boolean;
  ratings: number;
  numReviews: number;
}

const videoSchema = new Schema<IProductVideo>(
  {
    url: { type: String, required: true, maxlength: 500 },
    duration: { type: Number, required: true, min: 0 },
    bytes: { type: Number, required: true, min: 0 },
  },
  { _id: false }
);

// 2. Variant Schema
const variantSchema = new Schema<IVariant>(
  {
    sku: { type: String, required: true },
    attributes: { type: Object, required: true },
    price: { type: Number, required: true, min: 0 },
    stock: { type: Number, required: true, min: 0, default: 0 },
    images: [{ type: String }],
  },
  {
    _id: false,
    minimize: false,
  }
);

// 3. Discount Schema
const discountSchema = new Schema<IDiscount>(
  {
    type: {
      type: String,
      enum: ["percentage", "fixed"],
      required: true,
    },
    value: {
      type: Number,
      required: true,
      min: 0.01,
    },
    startsAt: {
      type: Date,
      default: null,
    },
    endsAt: {
      type: Date,
      default: null,
    },
  },
  { _id: false }
);

// 4. Product Schema
const productSchema = new Schema<IProduct>(
  {
    name: {
      type: String,
      required: [true, "Product name is required"],
      trim: true,
    },

    nameTranslations: {
      fr: { type: String, trim: true, default: "" },
      en: { type: String, trim: true, default: "" },
    },

    description: {
      ar: {
        type: String,
        required: [true, "Arabic description is required"],
        trim: true,
      },
      fr: { type: String, trim: true, default: "" },
      en: { type: String, trim: true, default: "" },
    },

    category: {
      type: Schema.Types.ObjectId,
      ref: "Category",
      required: [true, "Category is required"],
    },

    subCategory: {
      type: Schema.Types.ObjectId,
      ref: "Category",
      default: null,
    },

    audience: {
      type: String,
      enum: ["men", "women", "kids", "unisex", null],
      default: null,
    },

    // Optional. Trimmed, max 60 characters. Empty string = no brand.
    brand: { type: String, trim: true, maxlength: 60, default: "" },
    searchKey: { type: String, select: false, default: "" },

    images: [{ type: String, required: true }],

    video: { type: videoSchema, default: null },

    basePrice: {
      type: Number,
      required: [true, "Base price is required"],
      min: [0, "Price cannot be negative"],
    },

    discount: {
      type: discountSchema,
      default: null,
    },

    sellerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },

    options: [
      {
        name: { type: String, required: true },
        values: [{ type: String, required: true }],
      },
    ],

    variants: [variantSchema],

    status: {
      type: String,
      enum: ["active", "draft", "out_of_stock"],
      default: "active",
    },

    isFeatured: { type: Boolean, default: false },

    ratings: { type: Number, default: 0 },
    numReviews: { type: Number, default: 0 },
  },
  {
    timestamps: true,
    toJSON: { virtuals: true },
    toObject: { virtuals: true },
  }
);

// 5. Indexes
// Keep the search text up to date whenever a product is created or saved.
// (updateProduct uses findByIdAndUpdate, which skips hooks: it rebuilds it itself.)
productSchema.pre("validate", function () {
  if (
    this.isNew ||
    this.isModified("name") ||
    this.isModified("nameTranslations") ||
    this.isModified("brand") ||
    this.isModified("description")
  ) {
    this.searchKey = buildSearchKey({
      name: this.name,
      nameTranslations: this.nameTranslations,
      brand: this.brand,
      description: this.description,
    });
  }
});

productSchema.index({ status: 1, createdAt: -1, _id: -1 });

productSchema.index({ status: 1, category: 1, createdAt: -1, _id: -1 });

productSchema.index({ status: 1, subCategory: 1, createdAt: -1, _id: -1 });

productSchema.index({ status: 1, isFeatured: 1, createdAt: -1, _id: -1 });

productSchema.index({ sellerId: 1, createdAt: -1, _id: -1 });

productSchema.index({ status: 1, basePrice: 1 });

productSchema.index({ status: 1, audience: 1, createdAt: -1, _id: -1 });

// The "on sale" block of the home page: without this, MongoDB walks through
// every product (newest first) until it has found 10 that are discounted.
productSchema.index({
  status: 1,
  "discount.type": 1,
  createdAt: -1,
  _id: -1,
});

// The sellers pages and the home page count each seller's products and
// ratings. All the numbers are IN this index, so MongoDB never opens the
// products themselves (a "covered" query).
productSchema.index({ status: 1, sellerId: 1, numReviews: 1, ratings: 1 });

// 6. Export Model
const Product = mongoose.model<IProduct>("Product", productSchema);

export default Product;
