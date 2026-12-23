import { Types } from "mongoose";
import Order from "../models/Order";
import Product from "../models/Product";
import Review from "../models/Review";

// ---------------------------------------------------------------------------
// The public name of a reviewer: first name + the first letter of the last one.
// "Bassmala Ahmed Benali" -> "Bassmala B."   "Ahmed" -> "Ahmed"
// Nobody's full name is shown to strangers.
// ---------------------------------------------------------------------------
export const reviewerName = (fullName: string): string => {
  const parts = String(fullName ?? "")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return "—";

  const first = Array.from(parts[0]).slice(0, 24).join("");
  if (parts.length === 1) return first;

  const initial = Array.from(parts[parts.length - 1])[0];
  return `${first} ${initial}.`;
};

// ---------------------------------------------------------------------------
// Who may review: a customer who RECEIVED the product. At least one of his
// orders has a seller group that contains the product and is "delivered"
// (cancelled, refused or still-travelling orders do not count).
// Returns that order (the proof), or null.
// ---------------------------------------------------------------------------
export const findDeliveredOrder = async (
  userId: string | Types.ObjectId,
  productId: string | Types.ObjectId,
): Promise<{ _id: Types.ObjectId } | null> => {
  const order = await Order.findOne({
    customer: new Types.ObjectId(String(userId)),
    sellerGroups: {
      $elemMatch: {
        status: "delivered",
        "items.product": new Types.ObjectId(String(productId)),
      },
    },
  })
    .select("_id")
    .sort({ createdAt: -1 })
    .lean();

  return order ? { _id: order._id as Types.ObjectId } : null;
};

export type RatingSummary = {
  average: number; // 0 when there is no review
  count: number;
  // How many reviews gave 5, 4, 3, 2 and 1 stars
  distribution: Record<"1" | "2" | "3" | "4" | "5", number>;
};

const round = (value: number, digits: number): number => {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
};

// The numbers shown above the list of reviews (computed from the reviews
// themselves, so they always agree with the list)
export const ratingSummary = async (
  productId: string | Types.ObjectId,
): Promise<RatingSummary> => {
  const rows = await Review.aggregate<{ _id: number; count: number }>([
    { $match: { product: new Types.ObjectId(String(productId)) } },
    { $group: { _id: "$rating", count: { $sum: 1 } } },
  ]);

  const distribution = { "1": 0, "2": 0, "3": 0, "4": 0, "5": 0 };
  let count = 0;
  let sum = 0;
  for (const row of rows) {
    const key = String(row._id) as keyof typeof distribution;
    if (key in distribution) {
      distribution[key] = row.count;
      count += row.count;
      sum += row._id * row.count;
    }
  }

  return { average: count ? round(sum / count, 2) : 0, count, distribution };
};

// Writes the average and the count on the product itself: the product cards,
// the "sort by rating" and the stores' ratings read these two numbers, so the
// lists never have to look at the reviews.
// It COUNTS the reviews again every time (no "+1 / -1" shortcuts): the numbers
// can never drift, even if two reviews are saved at the same moment.
export const recomputeProductRating = async (
  productId: string | Types.ObjectId,
): Promise<{ average: number; count: number }> => {
  const { average, count } = await ratingSummary(productId);

  await Product.updateOne(
    { _id: new Types.ObjectId(String(productId)) },
    { $set: { ratings: average, numReviews: count } },
    // A new rating is not an edit of the product: keep its "updated" date
    { timestamps: false },
  );

  return { average, count };
};

// ---------------------------------------------------------------------------
// A product was deleted (alone, in a bulk delete, or with its seller): its
// reviews go with it, so no orphan stays in the database. The product (and its
// average) no longer exists, so nothing needs recounting.
// This never throws: the product is already gone, and a failure here must not
// turn a successful delete into an error. Any leftover is removed later by
// `scripts/cleanupOrphanReviews.ts --delete`.
// ---------------------------------------------------------------------------
const DELETE_CHUNK = 1000;

export const deleteReviewsOfProducts = async (
  productIds: (string | Types.ObjectId)[],
): Promise<void> => {
  try {
    for (let i = 0; i < productIds.length; i += DELETE_CHUNK) {
      const chunk = productIds
        .slice(i, i + DELETE_CHUNK)
        .map((id) => new Types.ObjectId(String(id)));
      await Review.deleteMany({ product: { $in: chunk } });
    }
  } catch (error) {
    console.error(
      "Could not delete the reviews of deleted products " +
        "(run scripts/cleanupOrphanReviews.ts --delete):",
      error,
    );
  }
};
