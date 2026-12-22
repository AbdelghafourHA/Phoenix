import { Request, Response } from "express";
import { sendError } from "../middlewares/errorHandler";
import cloudinary from "../config/cloudinary";
import { buildUploadSignature } from "../utils/productMedia";

// Custom Type for Request with file
interface UploadRequest extends Request {
  file?: Express.Multer.File;
}

export const uploadImage = async (
  req: UploadRequest,
  res: Response
): Promise<void> => {
  try {
    // 1. Check if file exists
    if (!req.file) {
      res.status(400).json({ status: "error", message: "No image provided" });
      return;
    }

    // Each user uploads into his own folder: phoenix_mall/products/<userId>
    // (this is what lets us check ownership when deleting later)
    const userId = (req as any).user.id;

    // 2. Upload to Cloudinary using a stream
    // We use a Promise to wait for Cloudinary to finish uploading the buffer
    const uploadResult = await new Promise<any>((resolve, reject) => {
      const uploadStream = cloudinary.uploader.upload_stream(
        {
          folder: `phoenix_mall/products/${userId}`, // one folder per user
          resource_type: "image",
          // Cloudinary reads the real file content: a renamed SVG is refused
          allowed_formats: ["jpg", "png", "webp"],
          transformation: [
            { width: 1600, height: 1600, crop: "limit", quality: "auto" },
          ],
        },
        (error, result) => {
          if (error) reject(error);
          else resolve(result);
        }
      );

      // End the stream with the file buffer from Multer
      uploadStream.end(req.file!.buffer);
    });

    // 3. Return the secure URL to the frontend
    res.status(200).json({
      status: "success",
      message: "Image uploaded successfully",
      data: {
        url: uploadResult.secure_url,
        public_id: uploadResult.public_id, // We need this to delete the image later
      },
    });
  } catch (error) {
    sendError(res, error, "Image upload failed");
  }
};

// ---------------------------------------------------------------------------
// POST /upload/signature   { kind: "image" | "video" }
//
// Photos and videos go from the seller's browser STRAIGHT to Cloudinary: they
// do not pass through (and do not load) this server. This endpoint only gives
// the browser a short-lived permission (a signature) for ONE file, with a
// file name chosen here, inside the seller's own folder.
// ---------------------------------------------------------------------------
export const getUploadSignature = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const kind = req.body?.kind;
    if (kind !== "image" && kind !== "video") {
      res
        .status(400)
        .json({ status: "error", message: 'kind must be "image" or "video"' });
      return;
    }

    const userId = (req as any).user.id as string;

    res.status(200).json({
      status: "success",
      data: buildUploadSignature(kind, userId),
    });
  } catch (error) {
    sendError(res, error, "Could not prepare the upload");
  }
};

// Delete Image from Cloudinary
export const deleteImage = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const { public_id } = req.body;
    // A product video is deleted the same way, but Cloudinary must be told
    const resourceType = req.body?.resource_type === "video" ? "video" : "image";

    if (!public_id || typeof public_id !== "string") {
      res
        .status(400)
        .json({ status: "error", message: "Public ID is required" });
      return;
    }

    // Ownership check: a seller can only delete images inside his own folder.
    // The admin can delete any product image.
    const user = (req as any).user as { id: string; role: string };
    const allowedPrefix =
      user.role === "super-admin"
        ? "phoenix_mall/products/"
        : `phoenix_mall/products/${user.id}/`;

    if (!public_id.startsWith(allowedPrefix) || public_id.includes("..")) {
      res.status(403).json({
        status: "error",
        message: "You can only delete your own images",
      });
      return;
    }

    // Destroy the image from Cloudinary
    const result = await cloudinary.uploader.destroy(public_id, {
      resource_type: resourceType,
      invalidate: true,
    });

    if (result.result !== "ok") {
      res
        .status(400)
        .json({ status: "error", message: "Failed to delete image" });
      return;
    }

    res.status(200).json({
      status: "success",
      message: "Image deleted successfully",
    });
  } catch (error) {
    sendError(res, error);
  }
};
