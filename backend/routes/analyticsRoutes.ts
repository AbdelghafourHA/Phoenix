import { Router } from "express";
import {
  getAdminAnalytics,
  getSellerAnalytics,
} from "../controllers/analyticsController";
import { protect, restrictTo } from "../middlewares/authMiddleware";

const router = Router();

router.use(protect);

// Each role sees only its own numbers
router.get("/seller", restrictTo("seller"), getSellerAnalytics);
router.get("/admin", restrictTo("super-admin"), getAdminAnalytics);

export default router;
