import { Router } from "express";
import {
  createOrder,
  getMyOrders,
  getMyOrder,
  updateOrderStatus,
  getSellerOrders,
  getAdminOrders,
  getPendingOrdersCount,
  getCheckoutByKey,
  markOrderPaymentCollected,
} from "../controllers/orderController";
import { protect, restrictTo } from "../middlewares/authMiddleware";
import { orderLimiter } from "../middlewares/rateLimiters";
import { validate } from "../middlewares/validate";
import { validateObjectId } from "../middlewares/validateObjectId";
import {
  createOrderSchema,
  updateOrderStatusSchema,
  updatePaymentStatusSchema,
} from "../validators/orderValidator";

const router = Router();

// Every order route needs a logged-in user
router.use(protect);

// Customer: place an order and follow it
router.post(
  "/",
  restrictTo("customer"),
  orderLimiter,
  validate(createOrderSchema),
  createOrder
);
router.get("/my", restrictTo("customer"), getMyOrders);
router.get("/my/:orderNumber", restrictTo("customer"), getMyOrder);
router.get("/checkout/:checkoutKey", restrictTo("customer"), getCheckoutByKey);

// Dashboards
router.get(
  "/pending-count",
  restrictTo("seller", "super-admin"),
  getPendingOrdersCount
);
router.get("/seller", restrictTo("seller"), getSellerOrders);
router.get("/admin", restrictTo("super-admin"), getAdminOrders);

// Change a status. Who may do what is decided in the controller
router.patch(
  "/:id/status",
  validateObjectId(),
  restrictTo("customer", "seller", "super-admin"),
  validate(updateOrderStatusSchema),
  updateOrderStatus
);
router.patch(
  "/:id/payment",
  validateObjectId(),
  restrictTo("super-admin"),
  validate(updatePaymentStatusSchema),
  markOrderPaymentCollected
);

export default router;
