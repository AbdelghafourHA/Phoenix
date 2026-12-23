import { Request, Response } from "express";
import { AppError, sendError } from "../middlewares/errorHandler";
import type { AuthRequest } from "../middlewares/authMiddleware";
import Product from "../models/Product";
import Review from "../models/Review";
import User from "../models/User";
import { notify, runSafely } from "../utils/notify";
import { revalidateTags, TAGS } from "../utils/revalidate";
import {
  findDeliveredOrder,
  ratingSummary,
  recomputeProductRating,
  reviewerName,
} from "../utils/reviews";

const currentUser = (req: Request) => (req as AuthRequest).user!;

// Express 5 types a route parameter as string | string[]. Ours are always one
// string (the routes check them with validateObjectId).
const param = (req: Request, name: string): string => String(req.params[name]);

const DEFAULT_LIMIT = 10;
const MAX_LIMIT = 30;

// "highest" / "lowest" put the newest first among equal ratings
const SORTS: Record<string, Record<string, 1 | -1>> = {
  newest: { createdAt: -1, _id: -1 },
  highest: { rating: -1, createdAt: -1, _id: -1 },
  lowest: { rating: 1, createdAt: -1, _id: -1 },
};

// What the website receives about a review. Never the customer's id or order.
const toPublic = (review: {
  _id: unknown;
  userName: string;
  rating: number;
  comment: string;
  createdAt: Date;
  updatedAt: Date;
}) => ({
  _id: String(review._id),
  userName: review.userName,
  rating: review.rating,
  comment: review.comment,
  createdAt: review.createdAt,
  // Changed after it was written (a minute of grace for typos right after)
  edited: review.updatedAt.getTime() - review.createdAt.getTime() > 60_000,
});

// A product that visitors can see (drafts are private: they answer 404, so
// nobody can even tell the product exists)
const loadVisibleProduct = async (productId: string) => {
  const product = await Product.findById(productId)
    .select("name status sellerId")
    .lean();
  if (!product || product.status === "draft") {
    throw new AppError("Product not found", 404);
  }
  return product;
};

// After ANY change of a review: the product's average and count are written
// again, and the website's cached pages (the product, the lists with its stars,
// its store's rating) are refreshed at once.
const afterChange = async (productId: string) => {
  const result = await recomputeProductRating(productId);
  revalidateTags(TAGS.product(productId), TAGS.products, TAGS.sellers);
  return result;
};

// ---------------------------------------------------------------------------
// GET /products/:productId/reviews?page=1&limit=10&sort=newest|highest|lowest
// Public (guests get a cached answer). Also carries the numbers of the summary
// (average, count, how many reviews per star) so the page needs ONE request.
// ---------------------------------------------------------------------------
export const getProductReviews = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    const productId = param(req, "productId");
    await loadVisibleProduct(productId);

    const page = Math.max(1, Math.floor(Number(req.query.page)) || 1);
    const limit = Math.min(
      MAX_LIMIT,
      Math.max(1, Math.floor(Number(req.query.limit)) || DEFAULT_LIMIT),
    );
    const sort = SORTS[String(req.query.sort)] ?? SORTS.newest;

    const [reviews, summary] = await Promise.all([
      Review.find({ product: productId })
        .sort(sort)
        .skip((page - 1) * limit)
        .limit(limit)
        .select("userName rating comment createdAt updatedAt")
        .lean(),
      ratingSummary(productId),
    ]);

    res.status(200).json({
      status: "success",
      data: { reviews: reviews.map(toPublic), summary },
      pagination: {
        page,
        limit,
        total: summary.count,
        totalPages: Math.max(1, Math.ceil(summary.count / limit)),
      },
    });
  } catch (error) {
    sendError(res, error);
  }
};

// ---------------------------------------------------------------------------
// GET /products/:productId/reviews/mine   (customer)
// Does the form show up? canReview = he received the product (or already
// reviewed it). `review` = his own review, to edit it.
// ---------------------------------------------------------------------------
export const getMyReview = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    const { id: userId } = currentUser(req);
    const productId = param(req, "productId");

    const [review, order] = await Promise.all([
      Review.findOne({ product: productId, user: userId })
        .select("userName rating comment createdAt updatedAt")
        .lean(),
      findDeliveredOrder(userId, productId),
    ]);

    res.set("Cache-Control", "private, no-store");
    res.status(200).json({
      status: "success",
      data: {
        canReview: Boolean(order) || Boolean(review),
        review: review ? toPublic(review) : null,
      },
    });
  } catch (error) {
    sendError(res, error);
  }
};

// ---------------------------------------------------------------------------
// POST /products/:productId/reviews   (customer)   { rating, comment }
// ---------------------------------------------------------------------------
export const createReview = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    const { id: userId } = currentUser(req);
    const productId = param(req, "productId");
    const { rating, comment } = req.body as { rating: number; comment: string };

    const product = await loadVisibleProduct(productId);

    // The rule that makes reviews trustworthy: only after DELIVERY
    const order = await findDeliveredOrder(userId, productId);
    if (!order) {
      throw new AppError(
        "You can review a product only after it was delivered to you",
        403,
      );
    }

    const user = await User.findById(userId).select("name").lean();
    if (!user) throw new AppError("User not found", 404);

    let review;
    try {
      review = await Review.create({
        product: productId,
        user: userId,
        order: order._id,
        userName: reviewerName(user.name),
        rating,
        comment,
      });
    } catch (error: any) {
      // The unique index: he already reviewed it (maybe in another tab)
      if (error?.code === 11000) {
        throw new AppError("You already reviewed this product", 409);
      }
      throw error;
    }

    const summary = await afterChange(productId);

    // The seller is told, in the background (it never delays the answer)
    runSafely("review notification", () =>
      notify({
        userId: product.sellerId,
        type: "seller_new_review",
        params: { productName: product.name, rating },
        link: `/products/${productId}#reviews`,
      }),
    );

    res.status(201).json({
      status: "success",
      message: "Review added",
      data: { review: toPublic(review), summary },
    });
  } catch (error) {
    sendError(res, error);
  }
};

// ---------------------------------------------------------------------------
// PUT /products/:productId/reviews/mine   (customer)   { rating, comment }
// ---------------------------------------------------------------------------
export const updateMyReview = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    const { id: userId } = currentUser(req);
    const productId = param(req, "productId");
    const { rating, comment } = req.body as { rating: number; comment: string };

    const review = await Review.findOneAndUpdate(
      { product: productId, user: userId },
      { $set: { rating, comment } },
      { new: true },
    ).lean();
    if (!review) throw new AppError("Review not found", 404);

    const summary = await afterChange(productId);

    res.status(200).json({
      status: "success",
      message: "Review updated",
      data: { review: toPublic(review), summary },
    });
  } catch (error) {
    sendError(res, error);
  }
};

// ---------------------------------------------------------------------------
// DELETE /products/:productId/reviews/mine   (customer)
// ---------------------------------------------------------------------------
export const deleteMyReview = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    const { id: userId } = currentUser(req);
    const productId = param(req, "productId");

    const deleted = await Review.findOneAndDelete({
      product: productId,
      user: userId,
    }).lean();
    if (!deleted) throw new AppError("Review not found", 404);

    const summary = await afterChange(productId);

    res.status(200).json({
      status: "success",
      message: "Review deleted",
      data: { summary },
    });
  } catch (error) {
    sendError(res, error);
  }
};

// ---------------------------------------------------------------------------
// DELETE /products/:productId/reviews/:reviewId   (super admin: moderation)
// For abusive or false reviews. The :productId in the address must match.
// ---------------------------------------------------------------------------
export const deleteReviewAsAdmin = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    const productId = param(req, "productId");
    const reviewId = param(req, "reviewId");

    const deleted = await Review.findOneAndDelete({
      _id: reviewId,
      product: productId,
    }).lean();
    if (!deleted) throw new AppError("Review not found", 404);

    const summary = await afterChange(productId);

    res.status(200).json({
      status: "success",
      message: "Review deleted",
      data: { summary },
    });
  } catch (error) {
    sendError(res, error);
  }
};
