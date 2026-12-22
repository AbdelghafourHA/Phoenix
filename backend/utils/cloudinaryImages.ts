import cloudinary from "../config/cloudinary";

// Every upload goes to phoenix_mall/products/<userId>/ (see uploadController).
// Because of that, the folder tells us WHO owns an image.
export const UPLOADS_FOLDER = "phoenix_mall/products";

// https://res.cloudinary.com/x/image/upload/v123/phoenix_mall/products/u1/abc.jpg
//   -> phoenix_mall/products/u1/abc
// "image" or "video": decided by the address (a video is stored under
// /video/upload/). Cloudinary needs to be told which one when deleting.
export const resourceTypeOf = (url: string): "image" | "video" =>
  url.includes("/video/upload/") ? "video" : "image";

export const publicIdFromUrl = (url: string): string | null => {
  const match = url.match(/\/upload\/(?:v\d+\/)?(.+)\.[a-zA-Z0-9]+$/);
  return match?.[1] ? decodeURIComponent(match[1]) : null;
};

// True only for an image that really is on OUR Cloudinary account AND inside
// this user's own folder. Checking the folder alone is not enough: a link like
// https://evil.com/upload/phoenix_mall/products/<id>/x.jpg would pass it.
const isOwnMedia = (
  url: string,
  userId: string,
  kind: "image" | "video"
): boolean => {
  try {
    const { protocol, hostname, pathname } = new URL(url);
    const cloudName = cloudinary.config().cloud_name;
    if (
      protocol !== "https:" ||
      hostname !== "res.cloudinary.com" ||
      !cloudName ||
      !pathname.startsWith(`/${cloudName}/${kind}/upload/`)
    ) {
      return false;
    }
  } catch {
    return false; // not a valid URL
  }

  const publicId = publicIdFromUrl(url);
  return (
    !!publicId &&
    publicId.startsWith(`${UPLOADS_FOLDER}/${userId}/`) &&
    !publicId.includes("..")
  );
};

export const isOwnUpload = (url: string, userId: string): boolean =>
  isOwnMedia(url, userId, "image");

// Same check for a product video
export const isOwnVideo = (url: string, userId: string): boolean =>
  isOwnMedia(url, userId, "video");

// Deletes images AND videos from Cloudinary, but ONLY files that live in the folder of
// one of the given users. This stops someone from deleting another seller's
// image by pasting its URL into his own product and then removing it.
export const deleteImagesFromCloudinary = async (
  imageUrls: string[], // image and video addresses
  allowedUserIds: string[]
) => {
  if (!imageUrls || imageUrls.length === 0) return;

  const allowedPrefixes = allowedUserIds.map(
    (id) => `${UPLOADS_FOLDER}/${id}/`
  );

  const deleteOne = async (url: string) => {
    try {
      const publicId = publicIdFromUrl(url);
      if (!publicId) return;

      const isAllowed = allowedPrefixes.some((prefix) =>
        publicId.startsWith(prefix)
      );
      if (!isAllowed) return; // not this user's image: never touch it

      // invalidate: the copy kept on Cloudinary's CDN is dropped too, so a
      // deleted photo or video really disappears
      await cloudinary.uploader.destroy(publicId, {
        resource_type: resourceTypeOf(url),
        invalidate: true,
      });
    } catch (error) {
      console.error(`Failed to delete image: ${url}`, error);
    }
  };

  // 10 at a time: a big "delete all" must not fire hundreds of requests at once.
  // Each image has its own try/catch, so one failure never stops the others.
  const BATCH_SIZE = 10;
  for (let i = 0; i < imageUrls.length; i += BATCH_SIZE) {
    await Promise.all(imageUrls.slice(i, i + BATCH_SIZE).map(deleteOne));
  }
};
