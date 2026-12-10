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

// Date as DD/MM/YYYY with Latin digits, built by hand: toLocaleDateString("ar-DZ")
// inserts invisible RTL marks that scramble the date inside an LTR cell.
// Uses the viewer's local time zone. Returns "" for a missing or invalid date.
export function formatDate(value: string | number | Date | null | undefined) {
  if (value === null || value === undefined || value === "") return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const day = String(date.getDate()).padStart(2, "0");
  const month = String(date.getMonth() + 1).padStart(2, "0");
  return `${day}/${month}/${date.getFullYear()}`;
}

// formatDate plus 24-hour time: "DD/MM/YYYY HH:mm". Same Latin digits, local
// time zone, and "" for a missing or invalid date.
export function formatDateTime(value: string | number | Date | null | undefined) {
  const day = formatDate(value);
  if (!day) return "";
  const date = new Date(value as string | number | Date);
  const hours = String(date.getHours()).padStart(2, "0");
  const minutes = String(date.getMinutes()).padStart(2, "0");
  return `${day} ${hours}:${minutes}`;
}

// "20% off" badge value. Never shows 0% for a real discount.
export function discountPercent(original: number, sale: number) {
  if (original <= 0 || sale >= original) return 0;
  return Math.min(100, Math.max(1, Math.round((1 - sale / original) * 100)));
}
