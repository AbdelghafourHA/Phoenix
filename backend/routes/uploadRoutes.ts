import { Router } from "express";
import {
  uploadImage,
  deleteImage,
  getUploadSignature,
} from "../controllers/uploadController";
import { upload } from "../middlewares/multer";
import { protect, restrictTo } from "../middlewares/authMiddleware";
import {
  uploadHourlyLimiter,
  uploadDailyLimiter,
  videoUploadLimiter,
} from "../middlewares/rateLimiters";

const router = Router();

// Protect the route: Only Sellers and Super Admins can upload images
router.use(protect);
router.use(restrictTo("seller", "super-admin"));

// 'image' is the name of the field the frontend will send
// The limits are per seller (after protect) and run BEFORE the file is read
router.post(
  "/",
  uploadHourlyLimiter,
  uploadDailyLimiter,
  upload.single("image"),
  uploadImage
);

// Permission to send ONE photo or ONE video straight to Cloudinary.
// The limits count the permissions given (that is what fills the storage).
router.post(
  "/signature",
  (req, res, next) =>
    req.body?.kind === "video"
      ? videoUploadLimiter(req, res, next)
      : uploadHourlyLimiter(req, res, next),
  uploadDailyLimiter,
  getUploadSignature
);

router.delete("/", deleteImage);

export default router;
