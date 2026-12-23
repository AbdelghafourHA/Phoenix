import mongoose, { Document, Schema, Types } from "mongoose";

// A customer's opinion of a product he really received.
// - ONE review per customer per product (unique index): he can edit or delete it.
// - `order` is the delivered order that proves the purchase ("verified purchase").
// - The product's average (Product.ratings) and count (Product.numReviews) are
//   recalculated from the reviews at every change (utils/reviews.ts).
export const MAX_REVIEW_COMMENT = 1000;

export interface IReview extends Document {
  product: Types.ObjectId;
  user: Types.ObjectId;
  order: Types.ObjectId;
  // "Bassmala A.": the public name, saved with the review so that showing
  // reviews never needs a second query and never shows a full name
  userName: string;
  rating: number; // 1 to 5, whole numbers
  comment: string; // may be empty
  createdAt: Date;
  updatedAt: Date;
}

const reviewSchema = new Schema<IReview>(
  {
    product: { type: Schema.Types.ObjectId, ref: "Product", required: true },
    user: { type: Schema.Types.ObjectId, ref: "User", required: true },
    order: { type: Schema.Types.ObjectId, ref: "Order", required: true },
    userName: { type: String, required: true, trim: true, maxlength: 60 },
    rating: { type: Number, required: true, min: 1, max: 5 },
    comment: {
      type: String,
      default: "",
      trim: true,
      maxlength: MAX_REVIEW_COMMENT,
    },
  },
  { timestamps: true }
);

// One review per customer and product. Also answers "did he review it?" and
// the star breakdown of a product (grouping by rating needs product + rating).
reviewSchema.index({ product: 1, user: 1 }, { unique: true });

// The three orders of the list on the product page (each one: newest on ties)
reviewSchema.index({ product: 1, createdAt: -1, _id: -1 });
reviewSchema.index({ product: 1, rating: -1, createdAt: -1, _id: -1 });
reviewSchema.index({ product: 1, rating: 1, createdAt: -1, _id: -1 });

const Review = mongoose.model<IReview>("Review", reviewSchema);

export default Review;
