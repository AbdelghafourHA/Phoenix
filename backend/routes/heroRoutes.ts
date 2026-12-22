import { Router } from "express";
import {
  getHero,
  getHeroAdmin,
  createHeroSlide,
  updateHeroSlide,
  deleteHeroSlide,
  reorderHeroSlides,
  updateHeroSettings,
} from "../controllers/heroController";
import { validate } from "../middlewares/validate";
import { validateObjectId } from "../middlewares/validateObjectId";
import { protect, restrictTo } from "../middlewares/authMiddleware";
import { publicCache } from "../middlewares/publicCache";
import {
  createHeroSlideSchema,
  updateHeroSlideSchema,
  reorderHeroSlidesSchema,
  heroSettingsSchema,
} from "../validators/heroValidator";

const router = Router();

// Public: the home page reads the visible slides
// Kept 30 s on the server; a change by the admin refreshes it at once
router.get("/", publicCache(30), getHero);

// Super admin only (keep "/manage", "/settings" and "/reorder" ABOVE "/:id")
router.get("/manage", protect, restrictTo("super-admin"), getHeroAdmin);

router.put(
  "/settings",
  protect,
  restrictTo("super-admin"),
  validate(heroSettingsSchema),
  updateHeroSettings
);

router.patch(
  "/reorder",
  protect,
  restrictTo("super-admin"),
  validate(reorderHeroSlidesSchema),
  reorderHeroSlides
);

router.post(
  "/",
  protect,
  restrictTo("super-admin"),
  validate(createHeroSlideSchema),
  createHeroSlide
);

router.put(
  "/:id",
  protect,
  restrictTo("super-admin"),
  validateObjectId(),
  validate(updateHeroSlideSchema),
  updateHeroSlide
);

router.delete(
  "/:id",
  protect,
  restrictTo("super-admin"),
  validateObjectId(),
  deleteHeroSlide
);

export default router;
