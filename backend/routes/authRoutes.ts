import { Router } from "express";
import {
  register,
  login,
  getMe,
  updateMyProfile,
  createSeller,
  getAllSellers,
  updateSeller,
  deleteSeller,
  bulkDeleteSellers,
  toggleSellerFeatured,
  getAllCustomers,
  deleteCustomer,
  bulkDeleteCustomers,
  setSellerActive,
  setCustomerActive,
} from "../controllers/authController";
import { validate } from "../middlewares/validate";
import {
  registerSchema,
  loginSchema,
  updateSellerSchema,
  updateMyProfileSchema,
  setActiveSchema,
} from "../validators/authValidator";
import { protect, restrictTo } from "../middlewares/authMiddleware";
import { validateObjectId } from "../middlewares/validateObjectId";
import { loginLimiter, registerLimiter } from "../middlewares/rateLimiters";

const router = Router();

router.post("/register", registerLimiter, validate(registerSchema), register);
router.post("/login", loginLimiter, validate(loginSchema), login);
router.get("/me", protect, getMe);
router.put("/me", protect, validate(updateMyProfileSchema), updateMyProfile);

router.post(
  "/create-seller",
  protect,
  restrictTo("super-admin"),
  validate(registerSchema),
  createSeller
);

router.get("/sellers", protect, restrictTo("super-admin"), getAllSellers);

router.delete(
  "/sellers/bulk",
  protect,
  restrictTo("super-admin"),
  bulkDeleteSellers
);

router.put(
  "/sellers/:id",
  protect,
  restrictTo("super-admin"),
  validateObjectId(),
  validate(updateSellerSchema),
  updateSeller
);

router.delete(
  "/sellers/:id",
  protect,
  restrictTo("super-admin"),
  validateObjectId(),
  deleteSeller
);

// Disable / enable a seller (instead of deleting him once he has orders)
router.patch(
  "/sellers/:id/active",
  protect,
  restrictTo("super-admin"),
  validateObjectId(),
  validate(setActiveSchema),
  setSellerActive
);

router.put(
  "/sellers/:id/featured",
  protect,
  restrictTo("super-admin"),
  validateObjectId(),
  toggleSellerFeatured
);

// ---------- Customers management (admin only): view and delete ----------
router.get("/customers", protect, restrictTo("super-admin"), getAllCustomers);

// Must stay BEFORE "/customers/:id", otherwise "bulk" would be read as an id
router.delete(
  "/customers/bulk",
  protect,
  restrictTo("super-admin"),
  bulkDeleteCustomers
);

// Disable / enable a customer
router.patch(
  "/customers/:id/active",
  protect,
  restrictTo("super-admin"),
  validateObjectId(),
  validate(setActiveSchema),
  setCustomerActive
);

router.delete(
  "/customers/:id",
  protect,
  restrictTo("super-admin"),
  validateObjectId(),
  deleteCustomer
);

export default router;
