import { Router } from "express";
import {
  getMyNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} from "../controllers/notificationController";
import { protect } from "../middlewares/authMiddleware";
import { validateObjectId } from "../middlewares/validateObjectId";

const router = Router();

// Every role has its own bell (customer, seller, admin)
router.use(protect);

router.get("/", getMyNotifications);
// "read-all" must stay BEFORE "/:id/read"
router.patch("/read-all", markAllNotificationsRead);
router.patch("/:id/read", validateObjectId(), markNotificationRead);

export default router;
