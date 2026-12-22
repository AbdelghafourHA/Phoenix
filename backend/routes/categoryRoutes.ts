import { Router } from "express";
import {
  getCategoryTree,
  getCategoryTreeAdmin,
  createCategory,
  updateCategory,
  deleteCategory,
} from "../controllers/categoryController";
import { validate } from "../middlewares/validate";
import { validateObjectId } from "../middlewares/validateObjectId";
import { protect, restrictTo } from "../middlewares/authMiddleware";
import { publicCache } from "../middlewares/publicCache";
import {
  createCategorySchema,
  updateCategorySchema,
} from "../validators/categoryValidator";

const router = Router();

// Public: anyone can read the active categories
// The tree rarely changes: 2 minutes on the server, 1 minute in the browser.
// A change by the admin refreshes it at once (middlewares/changeWatcher.ts).
router.get("/", publicCache(120, 60), getCategoryTree);

// Admin only (keep "/manage" ABOVE any "/:id" route)
router.get("/manage", protect, restrictTo("super-admin"), getCategoryTreeAdmin);

router.post(
  "/",
  protect,
  restrictTo("super-admin"),
  validate(createCategorySchema),
  createCategory
);

router.put(
  "/:id",
  protect,
  restrictTo("super-admin"),
  validateObjectId(),
  validate(updateCategorySchema),
  updateCategory
);

router.delete(
  "/:id",
  protect,
  restrictTo("super-admin"),
  validateObjectId(),
  deleteCategory
);

export default router;
