import { Router } from "express";
import {
  getActiveWilayas,
  getWilayaCommunes,
  getAllWilayas,
  updateWilayas,
} from "../controllers/shippingController";
import { protect, restrictTo } from "../middlewares/authMiddleware";
import { validate } from "../middlewares/validate";
import { updateWilayasSchema } from "../validators/shippingValidator";

const router = Router();

// Public: the checkout needs them (guests never reach it, but nothing is secret)
router.get("/wilayas", getActiveWilayas);
router.get("/wilayas/:code/communes", getWilayaCommunes);

// Super admin: manage the delivery prices and switch wilayas on/off
router.get("/admin/wilayas", protect, restrictTo("super-admin"), getAllWilayas);
router.put(
  "/admin/wilayas",
  protect,
  restrictTo("super-admin"),
  validate(updateWilayasSchema),
  updateWilayas
);

export default router;
