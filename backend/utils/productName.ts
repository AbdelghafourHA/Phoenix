// A product has ONE main name (`name`, the language the seller writes it in,
// usually Arabic) and two optional translations (French, English), like its
// description. Everything that only needs "a name" (search, stock warnings,
// CSV, analytics) keeps using the main name. The pages and emails the
// CUSTOMER reads use the translation of his language when there is one.

export type NameTranslations = { fr?: string | null; en?: string | null };

export type NameLang = "ar" | "fr" | "en";

// The name in the reader's language. Falls back to the main name, then to the
// other translation, so there is always something to show.
export const pickProductName = (
  name: string,
  translations: NameTranslations | null | undefined,
  lang: string
): string => {
  const fr = translations?.fr?.trim() || "";
  const en = translations?.en?.trim() || "";

  if (lang === "fr" && fr) return fr;
  if (lang === "en" && en) return en;
  return name || fr || en;
};
