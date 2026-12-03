import multer from "multer";
import { AppError } from "./errorHandler";

// Use memory storage for better performance
// This keeps the image in RAM temporarily before streaming to Cloudinary
const storage = multer.memoryStorage();

// Only real photo formats. SVG is refused: it can contain scripts.
// (The frontend uses the same list: frontend/lib/upload.ts)
const ALLOWED_TYPES = ["image/jpeg", "image/png", "image/webp"];

const fileFilter = (
  req: any,
  file: Express.Multer.File,
  cb: multer.FileFilterCallback
) => {
  if (ALLOWED_TYPES.includes(file.mimetype)) {
    cb(null, true);
  } else {
    cb(
      new AppError("Only JPG, PNG and WEBP images are allowed", 400) as any,
      false
    );
  }
};

// Initialize Multer
export const upload = multer({
  storage,
  limits: {
    fileSize: 5 * 1024 * 1024, // Limit file size to 5MB
    files: 1, // one image per request
  },
  fileFilter,
});
