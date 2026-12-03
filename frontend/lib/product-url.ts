// Product addresses look like  /products/nike-air-max-90-68a1f3c2e4b5d6a7b8c9d0e1
//                              /products/حذاء-رياضي-رجالي-68a1f3c2e4b5d6a7b8c9d0e1
// The readable part (slug) is for people and Google. The id at the END is what
// really identifies the product, so a renamed product (or an old /products/<id>
// link) still works and is redirected to the current address.

const OBJECT_ID_AT_END = /(?:^|-)([a-f\d]{24})$/i;
const MAX_SLUG_LENGTH = 60;

// "Écharpe en soie!!" -> "echarpe-en-soie"   "حذاء رياضي" -> "حذاء-رياضي"
export const slugify = (text: string): string =>
  text
    .normalize("NFD")
    .replace(/\p{M}/gu, "") // accents and Arabic diacritics
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "-") // anything else becomes a single hyphen
    .replace(/^-+|-+$/g, "")
    .slice(0, MAX_SLUG_LENGTH)
    .replace(/-+$/g, "");

// The readable form of the last URL part: "nike-air-max-<id>" (or just the id)
export const productSegment = (product: {
  _id: string;
  name: string;
}): string => {
  const slug = slugify(product.name);
  return slug ? `${slug}-${product._id}` : product._id;
};

// The path to use in links, sitemap and canonical tags (without the language).
// The segment is percent-encoded so Arabic names are valid in every context.
export const productPath = (product: { _id: string; name: string }): string =>
  `/products/${encodeURIComponent(productSegment(product))}`;

// Browsers and Next.js may give the URL part encoded or decoded
export const safeDecode = (value: string): string => {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
};

// "nike-air-max-<id>", "<id>" or their encoded forms -> the id, otherwise null.
// Works for any record (products, sellers...): the id is always at the end.
export const extractObjectId = (segment: string): string | null => {
  const match = safeDecode(segment).match(OBJECT_ID_AT_END);
  return match ? match[1].toLowerCase() : null;
};

export const extractProductId = extractObjectId;
