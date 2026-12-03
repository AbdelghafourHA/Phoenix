import mongoose, { Document, Schema } from "mongoose";

export interface ICategory extends Document {
  name: { ar: string; fr: string; en: string };
  slug: string;
  parent: mongoose.Types.ObjectId | null;
  order: number;
  isActive: boolean;
}

const categorySchema = new Schema<ICategory>(
  {
    name: {
      ar: { type: String, required: true, trim: true },
      fr: { type: String, required: true, trim: true },
      en: { type: String, required: true, trim: true },
    },
    // Stable key used in URLs and filters, e.g. "home-garden"
    slug: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
    },
    // null = main category, an id = sub-category (only 2 levels are allowed)
    parent: { type: Schema.Types.ObjectId, ref: "Category", default: null },
    // Display order (smaller number = shown first)
    order: { type: Number, default: 0 },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true }
);

categorySchema.index({ parent: 1, order: 1 });

const Category = mongoose.model<ICategory>("Category", categorySchema);

export default Category;
