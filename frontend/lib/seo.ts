import { routing } from "@/i18n/routing";

export const SITE_URL = (
  process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000"
).replace(/\/$/, "");

export const SITE_NAME = "Phoenix Mall";

// Google must NOT index a test copy of the website. The site is open to
// search engines only when NEXT_PUBLIC_SITE_URL is the real domain: on
// localhost, on a free *.vercel.app / *.onrender.com address, it tells every
// search engine to stay away (robots.txt + a noindex tag on every page).
// To index such an address on purpose: NEXT_PUBLIC_ALLOW_INDEXING=true
const siteHost = (() => {
  try {
    return new URL(SITE_URL).hostname;
  } catch {
    return "";
  }
})();

export const IS_INDEXABLE =
  process.env.NEXT_PUBLIC_ALLOW_INDEXING === "true" ||
  !(
    siteHost === "" ||
    siteHost === "localhost" ||
    siteHost === "127.0.0.1" ||
    siteHost.endsWith(".vercel.app") ||
    siteHost.endsWith(".onrender.com")
  );

// canonical + hreflang (ar / en / fr + x-default) for any page.
// `path` is the page path WITHOUT the locale, e.g. "" or "/products/123".
export function localeAlternates(locale: string, path = "") {
  const languages: Record<string, string> = {};
  for (const l of routing.locales) languages[l] = `/${l}${path}`;
  languages["x-default"] = `/${routing.defaultLocale}${path}`;
  return { canonical: `/${locale}${path}`, languages };
}

// Breadcrumb trail for Google (schema.org BreadcrumbList).
// `url` is a path WITH the locale (e.g. "/ar/products"); the last item (the
// page itself) may leave it out.
export function breadcrumbJsonLd(items: { name: string; url?: string }[]) {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((item, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name: item.name,
      ...(item.url ? { item: `${SITE_URL}${item.url}` } : {}),
    })),
  };
}
