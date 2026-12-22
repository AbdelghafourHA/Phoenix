import { Router } from "express";
import {
  getFeaturedSellers,
  getSellers,
  getSeller,
} from "../controllers/sellerController";
import { validateObjectId } from "../middlewares/validateObjectId";
import { publicCache } from "../middlewares/publicCache";

const router = Router();

// Public routes: no login needed (do NOT add protect here)
// These pages group ALL the products by seller: the answer is kept for a minute
router.get("/featured", publicCache(60), getFeaturedSellers);
router.get("/", publicCache(60), getSellers);
// Must stay BELOW "/featured", otherwise "featured" would be read as an id
router.get("/:id", validateObjectId(), publicCache(60), getSeller);

export default router;
