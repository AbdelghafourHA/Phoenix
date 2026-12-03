const LOCALES: Record<string, string> = {
  ar: "ar-DZ",
  en: "en-US",
  fr: "fr-DZ",
};

export function formatPrice(amount: number, locale: string) {
  return new Intl.NumberFormat(LOCALES[locale] ?? locale, {
    style: "currency",
    currency: "DZD",
    maximumFractionDigits: 0,
  }).format(amount);
}

// "20% off" badge value. Never shows 0% for a real discount.
export function discountPercent(original: number, sale: number) {
  if (original <= 0 || sale >= original) return 0;
  return Math.min(100, Math.max(1, Math.round((1 - sale / original) * 100)));
}
