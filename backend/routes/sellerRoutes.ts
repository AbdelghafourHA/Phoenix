import { Router } from "express";
import {
  getFeaturedSellers,
  getSellers,
  getSeller,
} from "../controllers/sellerController";
import { validateObjectId } from "../middlewares/validateObjectId";

const router = Router();

// Public routes: no login needed (do NOT add protect here)
router.get("/featured", getFeaturedSellers);
router.get(
  "/",
  (_req, res, next) => {
    res.set(
      "Cache-Control",
      "public, max-age=0, s-maxage=60, stale-while-revalidate=300"
    );
    next();
  },
  getSellers
);
// Must stay BELOW "/featured", otherwise "featured" would be read as an id
router.get("/:id", validateObjectId(), getSeller);

export default router;
