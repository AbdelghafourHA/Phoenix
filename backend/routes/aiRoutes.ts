import { Router } from "express";
import { protect, restrictTo } from "../middlewares/authMiddleware";
import { validate } from "../middlewares/validate";
import { aiHourlyLimiter, aiDailyLimiter } from "../middlewares/rateLimiters";
import { generateProductText, getAiStatus } from "../controllers/aiController";
import { productTextSchema } from "../validators/aiValidator";

const router = Router();

// The AI writer is a seller tool
router.use(protect, restrictTo("seller"));

router.get("/status", getAiStatus);
router.post(
  "/product-text",
  validate(productTextSchema), // garbage is rejected before it can use any quota
  aiHourlyLimiter,
  aiDailyLimiter,
  generateProductText
);

export default router;
