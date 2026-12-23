import express, { Router } from "express";
import {
  createProduct,
  getAllProducts,
  getSingleProduct,
  getBrands,
  updateProduct,
  adjustProductStock,
  deleteProduct,
  bulkDeleteProducts,
  bulkUpdateProductStatus,
  applyDiscount,
  toggleProductFeatured,
  getMyCategoryIds,
} from "../controllers/productController";
import {
  importProducts,
  exportProducts,
  importTemplate,
} from "../controllers/productImportController";
import { getSitemapProducts } from "../controllers/sitemapController";
import { importLimiter } from "../middlewares/rateLimiters";
import { validate } from "../middlewares/validate";
import {
  createProductSchema,
  updateProductSchema,
  adjustStockSchema,
} from "../validators/productValidator";
import {
  protect,
  restrictTo,
  optionalAuth,
} from "../middlewares/authMiddleware";
import { validateObjectId } from "../middlewares/validateObjectId";
import { publicCache } from "../middlewares/publicCache";

const router = Router();

// 1. Public Routes
// Guests get a 20 s cached answer (see middlewares/publicCache.ts)
router.get("/", publicCache(20), optionalAuth, getAllProducts);
// Must stay ABOVE "/:id", otherwise "brands" would be read as an id
router.get("/brands", publicCache(60), getBrands);
// Addresses and dates of every product, for the website's sitemap.
// Also ABOVE "/:id". Cached 5 minutes: Google reads it rarely.
router.get("/sitemap", publicCache(300), getSitemapProducts);
// Seller only. Also ABOVE "/:id" for the same reason
router.get("/my-categories", protect, restrictTo("seller"), getMyCategoryIds);
// CSV import / export (seller only). Also ABOVE "/:id": "export" is not an id
router.get("/export", protect, restrictTo("seller"), exportProducts);
router.get(
  "/import/template",
  protect,
  restrictTo("seller"),
  importTemplate
);
router.post(
  "/import",
  protect,
  restrictTo("seller"),
  importLimiter,
  // The file travels as text inside the JSON: a bigger body than elsewhere,
  // read only now that we know it is a logged-in seller
  express.json({ limit: "3mb" }),
  importProducts
);
// One product: guests get a 30 s cached answer. A product that was just
// changed is refreshed at once (see middlewares/changeWatcher.ts).
router.get(
  "/:id",
  validateObjectId(),
  publicCache(30),
  optionalAuth,
  getSingleProduct
);

// 2. Protected Routes
router.use(protect);

router.patch("/discounts", restrictTo("seller"), applyDiscount);

// Publish / move to draft for several products (seller: own products, admin: any)
router.patch(
  "/bulk-status",
  restrictTo("seller", "super-admin"),
  bulkUpdateProductStatus
);

// Bulk delete must be registered before /:id.
router.delete("/bulk", restrictTo("seller", "super-admin"), bulkDeleteProducts);

router.post(
  "/",
  restrictTo("seller", "super-admin"),
  validate(createProductSchema),
  createProduct
);

router.put(
  "/:id",
  validateObjectId(),
  restrictTo("seller", "super-admin"),
  validate(updateProductSchema),
  updateProduct
);

// Quick stock adjustment (add / remove units without the full edit page)
router.patch(
  "/:id/stock",
  validateObjectId(),
  restrictTo("seller", "super-admin"),
  validate(adjustStockSchema),
  adjustProductStock
);

router.delete(
  "/:id",
  validateObjectId(),
  restrictTo("seller", "super-admin"),
  deleteProduct
);

router.put(
  "/:id/featured",
  validateObjectId(),
  restrictTo("super-admin"),
  toggleProductFeatured
);

export default router;
