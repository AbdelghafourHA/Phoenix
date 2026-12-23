import { routing } from "@/i18n/routing";
import { SITE_URL } from "@/lib/seo";

// Products listed in ONE sitemap file. Every product appears in 3 languages,
// so a file holds 3 x this many addresses. Google accepts 50 000 addresses and
// 50 MB per file: 2 000 products stays far below both (even with long Arabic
// names in the addresses).
export const PRODUCTS_PER_SITEMAP = 2000;

const escapeXml = (value: string): string =>
  value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");

const isoDate = (value: string | Date | undefined): string | null => {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
};

export type SitemapPage = {
  // Path WITHOUT the language: "/products", "/products?category=phones"
  path: string;
  lastModified?: string | Date;
};

// One <url> per language. Each one also lists all the languages (hreflang),
// the same as the <link rel="alternate"> tags inside the page.
export function buildUrlSet(pages: SitemapPage[]): string {
  const out: string[] = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">',
  ];

  for (const page of pages) {
    const alternates = [
      ...routing.locales.map(
        (l) =>
          `<xhtml:link rel="alternate" hreflang="${l}" href="${escapeXml(
            `${SITE_URL}/${l}${page.path}`
          )}"/>`
      ),
      `<xhtml:link rel="alternate" hreflang="x-default" href="${escapeXml(
        `${SITE_URL}/${routing.defaultLocale}${page.path}`
      )}"/>`,
    ].join("");
    const lastmod = isoDate(page.lastModified);

    for (const locale of routing.locales) {
      out.push(
        `<url><loc>${escapeXml(`${SITE_URL}/${locale}${page.path}`)}</loc>${
          lastmod ? `<lastmod>${lastmod}</lastmod>` : ""
        }${alternates}</url>`
      );
    }
  }

  out.push("</urlset>");
  return out.join("\n");
}

// The list of sitemap files (what /sitemap.xml shows and robots.txt points to)
export function buildSitemapIndex(files: { loc: string }[]): string {
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...files.map((file) => `<sitemap><loc>${escapeXml(file.loc)}</loc></sitemap>`),
    "</sitemapindex>",
  ].join("\n");
}

// Search engines read a sitemap rarely: the CDN keeps it for an hour and keeps
// serving the old one while a new one is prepared.
export const xmlResponse = (xml: string): Response =>
  new Response(xml, {
    headers: {
      "Content-Type": "application/xml; charset=utf-8",
      "Cache-Control":
        "public, max-age=0, s-maxage=3600, stale-while-revalidate=86400",
    },
  });

// When the API is down the answer must NOT be kept by the CDN: a half-empty
// sitemap kept for an hour would be worse than none. Google tries again later.
export const sitemapUnavailable = (): Response =>
  new Response("Sitemap temporarily unavailable", {
    status: 503,
    headers: { "Cache-Control": "no-store", "Retry-After": "300" },
  });
