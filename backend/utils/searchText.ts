// Search is accent-, case- and letter-variant-insensitive:
//   "écharpe" = "echarpe"      "Nike" = "nike"
//   "أحذية"  = "احذية"          "مدرسة" = "مدرسه"      "على" = "علي"
// The SAME function normalizes what we store and what the customer types,
// so both sides always end up in the same form.

const ARABIC_INDIC_DIGITS = "٠١٢٣٤٥٦٧٨٩";

export const normalizeSearchText = (text: string): string =>
  text
    .normalize("NFKD")
    // accents (é -> e), Arabic diacritics (harakat) and the tatweel stretch (ـ)
    .replace(/[\p{M}\u0640]/gu, "")
    .toLowerCase()
    // Arabic letter variants
    .replace(/[أإآٱ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه")
    .replace(/ؤ/g, "و")
    .replace(/ئ/g, "ي")
    // Arabic-Indic digits -> 0-9
    .replace(/[٠-٩]/g, (digit) => String(ARABIC_INDIC_DIGITS.indexOf(digit)))
    // everything that is not a letter or a digit becomes a single space
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

// Descriptions can be long: only the first part is indexed, to keep documents small
const MAX_DESCRIPTION_CHARS = 2000;

// The text a product can be found by (names + brand + the 3 descriptions)
export const buildSearchKey = (parts: {
  name?: string | null;
  // The French and English names are searchable too
  nameTranslations?: { fr?: string | null; en?: string | null } | null;
  brand?: string | null;
  description?: { ar?: string; fr?: string; en?: string } | null;
}): string =>
  normalizeSearchText(
    [
      parts.name,
      parts.nameTranslations?.fr,
      parts.nameTranslations?.en,
      parts.brand,
      parts.description?.ar?.slice(0, MAX_DESCRIPTION_CHARS),
      parts.description?.fr?.slice(0, MAX_DESCRIPTION_CHARS),
      parts.description?.en?.slice(0, MAX_DESCRIPTION_CHARS),
    ]
      .filter(Boolean)
      .join(" ")
  );
