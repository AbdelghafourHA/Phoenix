import { apiClient } from "@/lib/api-client";

export const MAX_IMAGE_SIZE = 5 * 1024 * 1024; // same limit as the backend

// Same list as the backend (middlewares/multer.ts). No SVG: it can carry scripts.
export const ACCEPTED_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"];

// For <input type="file" accept={IMAGE_ACCEPT} />
export const IMAGE_ACCEPT = ACCEPTED_IMAGE_TYPES.join(",");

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

// Uploads one image through the backend and returns its Cloudinary URL
export async function uploadImage(file: File): Promise<string> {
  const formData = new FormData();
  formData.append("image", file);

  const res = await apiClient("/upload", { method: "POST", body: formData });
  return res.data.url as string;
}

// https://res.cloudinary.com/x/image/upload/v123/phoenix_mall/products/u1/abc.jpg
//   -> phoenix_mall/products/u1/abc
function publicIdFromUrl(url: string): string | null {
  const match = url.match(/\/upload\/(?:v\d+\/)?(.+)\.[a-zA-Z0-9]+$/);
  return match ? decodeURIComponent(match[1]) : null;
}

// Best effort: removes an unsaved image from Cloudinary. Never throws.
export async function deleteUploadedImage(url: string): Promise<void> {
  try {
    const public_id = publicIdFromUrl(url);
    if (!public_id) return;
    await apiClient("/upload", {
      method: "DELETE",
      body: JSON.stringify({ public_id }),
    });
  } catch {
    // ignore: the image just stays in Cloudinary
  }
}
