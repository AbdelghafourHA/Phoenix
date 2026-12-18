import { Router } from "express";
import {
  getActiveWilayas,
  getWilayaCommunes,
  getAllWilayas,
  updateWilayas,
  getWilayaCommunePrices,
  updateWilayaCommunePrices,
  quoteDelivery,
  getMyDelivery,
  updateMyDelivery,
  getSellerDeliveryAsAdmin,
  updateSellerDeliveryAsAdmin,
} from "../controllers/shippingController";
import { protect, restrictTo } from "../middlewares/authMiddleware";
import { validate } from "../middlewares/validate";
import {
  quoteDeliverySchema,
  updateCommunePricesSchema,
  updateSellerDeliverySchema,
  updateWilayasSchema,
} from "../validators/shippingValidator";

const router = Router();

// Public: the checkout needs them (guests never reach it, but nothing is secret)
router.get("/wilayas", getActiveWilayas);
router.get("/wilayas/:code/communes", getWilayaCommunes);

// Public (read only): can the sellers of this cart deliver to this commune?
router.post("/quote", validate(quoteDeliverySchema), quoteDelivery);

// Seller: where he delivers (his own coverage: places on/off, never prices)
router.get("/seller", protect, restrictTo("seller"), getMyDelivery);
router.put(
  "/seller",
  protect,
  restrictTo("seller"),
  validate(updateSellerDeliverySchema),
  updateMyDelivery
);

// Super admin: the same, for any seller
router.get(
  "/admin/sellers/:sellerId",
  protect,
  restrictTo("super-admin"),
  getSellerDeliveryAsAdmin
);
router.put(
  "/admin/sellers/:sellerId",
  protect,
  restrictTo("super-admin"),
  validate(updateSellerDeliverySchema),
  updateSellerDeliveryAsAdmin
);

// Super admin: manage the delivery prices and switch wilayas on/off
router.get("/admin/wilayas", protect, restrictTo("super-admin"), getAllWilayas);
router.put(
  "/admin/wilayas",
  protect,
  restrictTo("super-admin"),
  validate(updateWilayasSchema),
  updateWilayas
);

// Super admin: the home prices of single communes (the others use the wilaya's)
router.get(
  "/admin/wilayas/:code/communes",
  protect,
  restrictTo("super-admin"),
  getWilayaCommunePrices
);
router.put(
  "/admin/wilayas/:code/communes",
  protect,
  restrictTo("super-admin"),
  validate(updateCommunePricesSchema),
  updateWilayaCommunePrices
);

export default router;
