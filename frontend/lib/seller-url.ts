// Seller addresses look like  /sellers/zara-store-68a1f3c2e4b5d6a7b8c9d0e1
// Same idea as products (see product-url.ts): the readable part is for people
// and Google, the id at the END is what really identifies the seller.

import { extractObjectId, slugify } from "@/lib/product-url";

// The readable form of the last URL part: "zara-store-<id>" (or just the id)
export const sellerSegment = (seller: {
  _id: string;
  name: string;
}): string => {
  const slug = slugify(seller.name);
  return slug ? `${slug}-${seller._id}` : seller._id;
};

// The path to use in links, sitemap and canonical tags (without the language)
export const sellerPath = (seller: { _id: string; name: string }): string =>
  `/sellers/${encodeURIComponent(sellerSegment(seller))}`;

export const extractSellerId = extractObjectId;
