// A product description can be { ar, fr, en } (new) or plain text (old products)
export type ProductDescription =
  | string
  | { ar?: string; fr?: string; en?: string }
  | null
  | undefined;

// The description in the visitor's language, falling back to Arabic
export function productDescription(
  description: ProductDescription,
  locale: string
): string {
  if (!description) return "";
  if (typeof description === "string") return description;

  const lang = locale as "ar" | "fr" | "en";
  return (
    description[lang]?.trim() ||
    description.ar?.trim() ||
    description.fr?.trim() ||
    description.en?.trim() ||
    ""
  );
}
