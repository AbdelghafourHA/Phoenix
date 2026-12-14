import { Router } from "express";
import {
  register,
  login,
  login2fa,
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
import {
  logout,
  logoutAll,
  verifyEmail,
  resendVerification,
  forgotPassword,
  resetPassword,
} from "../controllers/accountController";
import {
  getTwoFactorStatus,
  setupTwoFactor,
  enableTwoFactor,
  disableTwoFactor,
  regenerateBackupCodes,
} from "../controllers/twoFactorController";
import { validate } from "../middlewares/validate";
import {
  registerSchema,
  loginSchema,
  updateSellerSchema,
  updateMyProfileSchema,
  setActiveSchema,
  forgotPasswordSchema,
  resetPasswordSchema,
  verifyEmailSchema,
  twoFactorLoginSchema,
  twoFactorSetupSchema,
  twoFactorEnableSchema,
  twoFactorManageSchema,
} from "../validators/authValidator";
import { protect, restrictTo } from "../middlewares/authMiddleware";
import { validateObjectId } from "../middlewares/validateObjectId";
import { limitRequests } from "../utils/rateLimit";
import type { AuthRequest } from "../middlewares/authMiddleware";

const HOUR = 60 * 60 * 1000;

const router = Router();

// These limits are kept in MongoDB (see utils/rateLimit.ts). The failed-login
// limits are inside the login controller itself.
router.post(
  "/register",
  limitRequests({
    name: "register-ip",
    limit: 10,
    windowMs: HOUR,
    message: "Too many accounts created, please try again later",
  }),
  validate(registerSchema),
  register
);
router.post("/login", validate(loginSchema), login);
// Second step of the admin login (the wrong-code limits are inside it)
router.post("/login/2fa", validate(twoFactorLoginSchema), login2fa);
router.post("/logout", logout);
router.post("/logout-all", protect, logoutAll);

// Email confirmation and password reset
router.post(
  "/verify-email",
  limitRequests({
    name: "verify-ip",
    limit: 30,
    windowMs: HOUR,
    message: "Too many attempts, please try again later",
  }),
  validate(verifyEmailSchema),
  verifyEmail
);
router.post(
  "/resend-verification",
  protect,
  limitRequests({
    name: "resend-user",
    limit: 3,
    windowMs: HOUR,
    message: "Too many emails requested, please try again later",
    by: (req) => String((req as AuthRequest).user?.id ?? req.ip),
  }),
  resendVerification
);
router.post(
  "/forgot-password",
  limitRequests({
    name: "forgot-ip",
    limit: 10,
    windowMs: HOUR,
    message: "Too many attempts, please try again later",
  }),
  validate(forgotPasswordSchema),
  forgotPassword
);
router.post(
  "/reset-password",
  limitRequests({
    name: "reset-ip",
    limit: 20,
    windowMs: HOUR,
    message: "Too many attempts, please try again later",
  }),
  validate(resetPasswordSchema),
  resetPassword
);

// Two-factor login of the admin (authenticator app). The wrong-password and
// wrong-code limits are inside the controller.
router.get(
  "/2fa/status",
  protect,
  restrictTo("super-admin"),
  getTwoFactorStatus
);
router.post(
  "/2fa/setup",
  protect,
  restrictTo("super-admin"),
  validate(twoFactorSetupSchema),
  setupTwoFactor
);
router.post(
  "/2fa/enable",
  protect,
  restrictTo("super-admin"),
  validate(twoFactorEnableSchema),
  enableTwoFactor
);
router.post(
  "/2fa/disable",
  protect,
  restrictTo("super-admin"),
  validate(twoFactorManageSchema),
  disableTwoFactor
);
router.post(
  "/2fa/backup-codes",
  protect,
  restrictTo("super-admin"),
  validate(twoFactorManageSchema),
  regenerateBackupCodes
);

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
