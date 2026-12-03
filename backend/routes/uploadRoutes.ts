import { Router } from "express";
import { uploadImage, deleteImage } from "../controllers/uploadController";
import { upload } from "../middlewares/multer";
import { protect, restrictTo } from "../middlewares/authMiddleware";

const router = Router();

// Protect the route: Only Sellers and Super Admins can upload images
router.use(protect);
router.use(restrictTo("seller", "super-admin"));

// 'image' is the name of the field the frontend will send
router.post("/", upload.single("image"), uploadImage);
router.delete("/", deleteImage);

export default router;
