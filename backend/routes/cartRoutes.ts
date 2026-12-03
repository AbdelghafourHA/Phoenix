import { Router } from "express";
import { checkCart } from "../controllers/cartController";
import { validate } from "../middlewares/validate";
import { checkCartSchema } from "../validators/cartValidator";

const router = Router();

// Public: guests have a cart too
router.post("/check", validate(checkCartSchema), checkCart);

export default router;
