import { apiClient } from "@/lib/api-client";

// ---------------------------------------------------------------------------
// Limits (the backend checks the same numbers: utils/productMedia.ts)
// ---------------------------------------------------------------------------
export const MAX_IMAGE_SIZE = 5 * 1024 * 1024; // same limit as before

// Same list as the backend (middlewares/multer.ts). No SVG: it can carry scripts.
export const ACCEPTED_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"];

// For <input type="file" accept={IMAGE_ACCEPT} />
export const IMAGE_ACCEPT = ACCEPTED_IMAGE_TYPES.join(",");

export const MAX_VIDEO_SIZE = 50 * 1024 * 1024; // 50 MB
export const MAX_VIDEO_SECONDS = 90;
export const ACCEPTED_VIDEO_TYPES = ["video/mp4", "video/quicktime", "video/webm"];
export const VIDEO_ACCEPT = ACCEPTED_VIDEO_TYPES.join(",");

// Returns an error message, or null if the file is fine
// `t` is the "Dashboard.common" translator
export function validateImageFile(
  file: File,
  t: (key: "imageType" | "imageSize", values: { name: string }) => string
): string | null {
  if (!ACCEPTED_IMAGE_TYPES.includes(file.type)) {
    return t("imageType", { name: file.name });
  }
  if (file.size > MAX_IMAGE_SIZE) {
    return t("imageSize", { name: file.name });
  }
  return null;
}

export function validateVideoFile(
  file: File,
  t: (key: "videoType" | "videoSize", values: { name: string }) => string
): string | null {
  if (!ACCEPTED_VIDEO_TYPES.includes(file.type)) {
    return t("videoType", { name: file.name });
  }
  if (file.size > MAX_VIDEO_SIZE) {
    return t("videoSize", { name: file.name });
  }
  return null;
}

// How long a video is, read by the browser before anything is uploaded.
// Returns null when the browser cannot read this file (the server checks it
// again anyway).
export function readVideoDuration(file: File): Promise<number | null> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const video = document.createElement("video");
    let finished = false;

    const finish = (value: number | null) => {
      if (finished) return;
      finished = true;
      URL.revokeObjectURL(url);
      video.removeAttribute("src");
      video.load();
      resolve(value);
    };

    video.preload = "metadata";
    video.onloadedmetadata = () =>
      finish(Number.isFinite(video.duration) ? video.duration : null);
    video.onerror = () => finish(null);
    setTimeout(() => finish(null), 8000);
    video.src = url;
  });
}

// ---------------------------------------------------------------------------
// Direct upload: the file goes from the browser STRAIGHT to Cloudinary.
// It does not pass through our server (which would have to hold every photo
// and video in memory). Our server only gives a short permission (a
// signature) for one file, with a file name chosen by the server.
// ---------------------------------------------------------------------------
type Signature = {
  uploadUrl: string;
  apiKey: string;
  signature: string;
  params: Record<string, string>;
};

// The direct way is not available (offline, blocked, signature refused...).
// For photos we then use the old way through our server.
class DirectUploadUnavailable extends Error {}

async function getSignature(kind: "image" | "video"): Promise<Signature> {
  try {
    const res = await apiClient("/upload/signature", {
      method: "POST",
      body: JSON.stringify({ kind }),
    });
    return res.data as Signature;
  } catch (error: any) {
    // 429 (too many uploads) and 401/403 are real answers: show them
    if (error?.status === 429 || error?.status === 401 || error?.status === 403) {
      throw error;
    }
    throw new DirectUploadUnavailable(error?.message);
  }
}

type CloudinaryResult = { secure_url: string; public_id: string };

function sendToCloudinary(
  signature: Signature,
  file: File,
  onProgress?: (percent: number) => void
): Promise<CloudinaryResult> {
  return new Promise((resolve, reject) => {
    const form = new FormData();
    // Exactly the signed values, unchanged
    Object.entries(signature.params).forEach(([key, value]) =>
      form.append(key, value)
    );
    form.append("api_key", signature.apiKey);
    form.append("signature", signature.signature);
    form.append("file", file); // the file goes last

    const xhr = new XMLHttpRequest();
    xhr.open("POST", signature.uploadUrl);
    xhr.timeout = 10 * 60 * 1000; // 10 minutes (a video on a slow connection)

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && onProgress) {
        onProgress(Math.min(99, Math.round((event.loaded / event.total) * 100)));
      }
    };

    xhr.onload = () => {
      let body: any = null;
      try {
        body = JSON.parse(xhr.responseText);
      } catch {
        body = null;
      }
      if (xhr.status >= 200 && xhr.status < 300 && body?.secure_url) {
        onProgress?.(100);
        resolve({ secure_url: body.secure_url, public_id: body.public_id });
        return;
      }
      // Cloudinary refused the file itself (wrong format, too big...)
      reject(new Error(body?.error?.message || `Upload failed (${xhr.status})`));
    };

    // Could not reach Cloudinary at all
    xhr.onerror = () => reject(new DirectUploadUnavailable("Network error"));
    xhr.ontimeout = () => reject(new Error("The upload took too long"));
    xhr.send(form);
  });
}

// The old way: through our server (photos only). Kept as a safety net.
async function uploadImageThroughServer(file: File): Promise<string> {
  const formData = new FormData();
  formData.append("image", file);

  const res = await apiClient("/upload", { method: "POST", body: formData });
  return res.data.url as string;
}

// Uploads one image and returns its Cloudinary URL
export async function uploadImage(
  file: File,
  onProgress?: (percent: number) => void
): Promise<string> {
  try {
    const signature = await getSignature("image");
    const result = await sendToCloudinary(signature, file, onProgress);
    return result.secure_url;
  } catch (error) {
    if (error instanceof DirectUploadUnavailable) {
      return uploadImageThroughServer(file);
    }
    throw error;
  }
}

// Uploads one product video and returns its Cloudinary URL.
// The server checks its real size and length when the product is saved.
export async function uploadVideo(
  file: File,
  onProgress?: (percent: number) => void
): Promise<string> {
  try {
    const signature = await getSignature("video");
    const result = await sendToCloudinary(signature, file, onProgress);
    return result.secure_url;
  } catch (error) {
    if (error instanceof DirectUploadUnavailable) {
      throw new Error("Could not reach the video server. Check your connection.");
    }
    throw error;
  }
}

// https://res.cloudinary.com/x/image/upload/v123/phoenix_mall/products/u1/abc.jpg
//   -> phoenix_mall/products/u1/abc
function publicIdFromUrl(url: string): string | null {
  const match = url.match(/\/upload\/(?:v\d+\/)?(.+)\.[a-zA-Z0-9]+$/);
  return match ? decodeURIComponent(match[1]) : null;
}

// Best effort: removes an unsaved image or video from Cloudinary. Never throws.
export async function deleteUploadedImage(url: string): Promise<void> {
  try {
    const public_id = publicIdFromUrl(url);
    if (!public_id) return;
    await apiClient("/upload", {
      method: "DELETE",
      body: JSON.stringify({
        public_id,
        resource_type: url.includes("/video/upload/") ? "video" : "image",
      }),
    });
  } catch {
    // ignore: the file just stays in Cloudinary
  }
}
