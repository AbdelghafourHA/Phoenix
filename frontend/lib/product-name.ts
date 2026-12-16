// A product has ONE main name (`name`, usually Arabic) and two optional
// translations (French, English), like its description.
// Every page the customer reads shows the name in his language.

export type NameTranslations =
  | { fr?: string | null; en?: string | null }
  | null
  | undefined;

// Anything that has a main name and maybe translations (a product, a cart line)
export interface NamedProduct {
  name: string;
  nameTranslations?: NameTranslations;
}

// The name in the visitor's language. Falls back to the main name, so there
// is always something to show (old products have no translations at all).
export function productName(
  product: NamedProduct | null | undefined,
  locale: string
): string {
  if (!product) return "";
  const fr = product.nameTranslations?.fr?.trim() || "";
  const en = product.nameTranslations?.en?.trim() || "";

  if (locale === "fr" && fr) return fr;
  if (locale === "en" && en) return en;
  return product.name || fr || en || "";
}

// Same, for an order line: the order keeps a copy of the names as they were
export function orderItemName(
  item: { name: string; nameFr?: string | null; nameEn?: string | null },
  locale: string
): string {
  return productName(
    { name: item.name, nameTranslations: { fr: item.nameFr, en: item.nameEn } },
    locale
  );
}
