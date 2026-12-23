import { Router } from "express";
import {
  getProductReviews,
  getMyReview,
  createReview,
  updateMyReview,
  deleteMyReview,
  deleteReviewAsAdmin,
} from "../controllers/reviewController";
import { protect, restrictTo } from "../middlewares/authMiddleware";
import { publicCache } from "../middlewares/publicCache";
import { reviewWriteLimiter } from "../middlewares/rateLimiters";
import { validate } from "../middlewares/validate";
import { validateObjectId } from "../middlewares/validateObjectId";
import { reviewSchema } from "../validators/reviewValidator";

// Mounted at /api/products/:productId/reviews (see index.ts: it must be
// mounted BEFORE /api/products, whose router asks every request to log in)
const router = Router({ mergeParams: true });

router.use(validateObjectId("productId"));

// Public: anybody can read the reviews (guests: 30 s cached answer)
router.get("/", publicCache(30), getProductReviews);

// From here on a logged-in user is needed
router.use(protect);

// Customers (a seller cannot review, least of all his own products)
router.get("/mine", restrictTo("customer"), getMyReview);
router.post(
  "/",
  restrictTo("customer"),
  reviewWriteLimiter,
  validate(reviewSchema),
  createReview
);
router.put(
  "/mine",
  restrictTo("customer"),
  reviewWriteLimiter,
  validate(reviewSchema),
  updateMyReview
);
router.delete("/mine", restrictTo("customer"), reviewWriteLimiter, deleteMyReview);

// Moderation. After "/mine": "mine" is not a review id
router.delete(
  "/:reviewId",
  restrictTo("super-admin"),
  validateObjectId("reviewId"),
  deleteReviewAsAdmin
);

export default router;
