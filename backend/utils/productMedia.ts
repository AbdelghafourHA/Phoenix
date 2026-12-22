import { randomBytes } from "crypto";
import cloudinary from "../config/cloudinary";
import { AppError } from "../middlewares/errorHandler";
import {
  UPLOADS_FOLDER,
  isOwnVideo,
  publicIdFromUrl,
} from "./cloudinaryImages";

// ---------------------------------------------------------------------------
// Limits of the product media (the dashboard form uses the same numbers:
// frontend/lib/upload.ts)
// ---------------------------------------------------------------------------
export const MAX_VIDEO_BYTES = 50 * 1024 * 1024; // 50 MB
export const MAX_VIDEO_SECONDS = 90;
export const VIDEO_FORMATS = ["mp4", "mov", "webm"];
export const IMAGE_FORMATS = ["jpg", "png", "webp"];

// What Cloudinary does to the file when it receives it
//  - photo: kept at most 1600 px wide/high, compressed. The big original is
//    NOT stored, so a 10 MB phone photo costs about 300 KB of storage.
//  - video: an mp4 (h264) copy is prepared in the background, so every phone
//    and browser can play it. The player asks for exactly this copy
//    (frontend/lib/cloudinary-video.ts must use the same text).
export const IMAGE_TRANSFORMATION = "c_limit,h_1600,q_auto,w_1600";
export const VIDEO_EAGER = "f_mp4,vc_h264,q_auto,c_limit,h_1280,w_1280";

export type MediaKind = "image" | "video";

// ---------------------------------------------------------------------------
// The parameters the browser must send to Cloudinary, and their signature.
// The browser cannot change any of them: Cloudinary refuses the upload when
// the signature does not match. The file name is chosen HERE (random), inside
// the seller's own folder, so a seller can never overwrite or reach the
// file of another seller.
// ---------------------------------------------------------------------------
export const buildUploadSignature = (kind: MediaKind, userId: string) => {
  const config = cloudinary.config();
  const apiSecret = config.api_secret;
  if (!config.cloud_name || !config.api_key || !apiSecret) {
    throw new AppError("Uploads are not configured", 503);
  }

  const timestamp = Math.round(Date.now() / 1000);
  const publicId = `${UPLOADS_FOLDER}/${userId}/${randomBytes(12).toString(
    "hex",
  )}`;

  // Every value is a string: this is exactly what the browser will send
  const params: Record<string, string> =
    kind === "image"
      ? {
          allowed_formats: IMAGE_FORMATS.join(","),
          public_id: publicId,
          timestamp: String(timestamp),
          transformation: IMAGE_TRANSFORMATION,
        }
      : {
          allowed_formats: VIDEO_FORMATS.join(","),
          eager: VIDEO_EAGER,
          eager_async: "true",
          public_id: publicId,
          timestamp: String(timestamp),
        };

  const signature = cloudinary.utils.api_sign_request(params, apiSecret);

  return {
    uploadUrl: `https://api.cloudinary.com/v1_1/${config.cloud_name}/${kind}/upload`,
    apiKey: config.api_key,
    signature,
    params, // sent as they are, next to the file
    maxBytes: kind === "video" ? MAX_VIDEO_BYTES : 10 * 1024 * 1024,
  };
};

// ---------------------------------------------------------------------------
// A video address received from the dashboard is only a text: before it is
// saved, ask Cloudinary what the file REALLY is (the browser could lie).
//  - it must be inside the seller's own folder
//  - it must not be bigger / longer than the limits (it is deleted if it is)
// Returns what is stored in the database.
// ---------------------------------------------------------------------------
export const inspectVideo = async (
  url: string,
  ownerIds: string[],
): Promise<{ url: string; duration: number; bytes: number }> => {
  if (!ownerIds.some((id) => isOwnVideo(url, id))) {
    throw new AppError("The video must be uploaded from your dashboard", 400);
  }

  const publicId = publicIdFromUrl(url);
  if (!publicId) throw new AppError("Invalid video address", 400);

  let info: any;
  try {
    info = await cloudinary.api.resource(publicId, { resource_type: "video" });
  } catch (error: any) {
    const status = error?.http_code ?? error?.error?.http_code;
    if (status === 404) {
      throw new AppError(
        "The video was not found. Please upload it again",
        400,
      );
    }
    console.error("Video check failed:", error?.message ?? error);
    throw new AppError(
      "Could not check the video right now. Please try again",
      502,
    );
  }

  const readDuration = (data: any): number =>
    Number(data?.duration ?? data?.video?.duration);

  let bytes = Number(info?.bytes);
  let duration = readDuration(info);

  // The Admin API does not always return the duration of a video. The upload
  // API describes the same file with it, so ask there before giving up.
  if (!Number.isFinite(duration) || !Number.isFinite(bytes)) {
    try {
      const again: any = await cloudinary.uploader.explicit(publicId, {
        type: "upload",
        resource_type: "video",
      });
      if (!Number.isFinite(bytes)) bytes = Number(again?.bytes);
      if (!Number.isFinite(duration)) duration = readDuration(again);
    } catch (error: any) {
      console.error("Video second check failed:", error?.message ?? error);
    }
  }

  // The size is the real cost guard, so it is required. A duration that
  // Cloudinary cannot tell is not a reason to refuse a good file: the browser
  // already checked it, and the size limit still applies.
  if (!Number.isFinite(bytes)) {
    throw new AppError("The video file could not be read", 400);
  }
  if (!Number.isFinite(duration)) {
    console.warn(`Video ${publicId}: duration unknown, saved without it`);
    duration = 0;
  }

  if (bytes > MAX_VIDEO_BYTES || duration > MAX_VIDEO_SECONDS) {
    // Too big: it must not stay on Cloudinary (and be paid for)
    try {
      await cloudinary.uploader.destroy(publicId, {
        resource_type: "video",
        invalidate: true,
      });
    } catch (error) {
      console.error("Could not delete a too long video:", error);
    }
    throw new AppError(
      `The video is too big: at most ${Math.round(
        MAX_VIDEO_BYTES / (1024 * 1024),
      )} MB and ${MAX_VIDEO_SECONDS} seconds`,
      400,
    );
  }

  return { url, duration: Math.round(duration * 10) / 10, bytes };
};
