import { Request, Response } from "express";
import { Types } from "mongoose";
import { AuthRequest } from "../middlewares/authMiddleware";
import { AppError, sendError } from "../middlewares/errorHandler";
import Notification from "../models/Notification";

const currentUserId = (req: Request) =>
  new Types.ObjectId((req as AuthRequest).user!.id);

const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 50;

// GET /notifications?limit=20
// The bell asks for this every minute: the newest notifications AND the number
// of unread ones (the unread number counts all of them, not only this page).
export const getMyNotifications = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const user = currentUserId(req);
    const requested = Number.parseInt(String(req.query.limit ?? ""), 10);
    const limit = Number.isFinite(requested)
      ? Math.min(Math.max(requested, 1), MAX_LIMIT)
      : DEFAULT_LIMIT;

    const [notifications, unreadCount] = await Promise.all([
      Notification.find({ user })
        .sort({ createdAt: -1, _id: -1 })
        .limit(limit)
        .select("type params link readAt createdAt")
        .lean(),
      Notification.countDocuments({ user, readAt: null }),
    ]);

    res.status(200).json({
      status: "success",
      data: { notifications, unreadCount },
    });
  } catch (error) {
    sendError(res, error);
  }
};

// PATCH /notifications/read-all
export const markAllNotificationsRead = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    await Notification.updateMany(
      { user: currentUserId(req), readAt: null },
      { $set: { readAt: new Date() } }
    );

    res.status(200).json({
      status: "success",
      message: "All notifications marked as read",
    });
  } catch (error) {
    sendError(res, error);
  }
};

// PATCH /notifications/:id/read
// The user filter makes sure nobody can touch somebody else's notification.
export const markNotificationRead = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const result = await Notification.updateOne(
      { _id: req.params.id, user: currentUserId(req), readAt: null },
      { $set: { readAt: new Date() } }
    );

    // Already read is fine; a notification that is not his (or does not exist) is not
    if (result.matchedCount === 0) {
      const exists = await Notification.exists({
        _id: req.params.id,
        user: currentUserId(req),
      });
      if (!exists) throw new AppError("Notification not found", 404);
    }

    res.status(200).json({
      status: "success",
      message: "Notification marked as read",
    });
  } catch (error) {
    sendError(res, error);
  }
};
