import type { MetadataRoute } from "next";
import { routing } from "@/i18n/routing";
import { SITE_URL } from "@/lib/seo";
import { getProducts, getCategories, getSellers } from "@/lib/server-api";
import { productPath } from "@/lib/product-url";
import { sellerPath } from "@/lib/seller-url";

export const dynamic = "force-dynamic";

export const revalidate = 3600; // rebuild the sitemap at most once per hour

const languagesFor = (path: string) => ({
  languages: Object.fromEntries(
    routing.locales.map((l) => [l, `${SITE_URL}/${l}${path}`])
  ),
});

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const entries: MetadataRoute.Sitemap = [];

  // Static pages, one entry per language
  for (const path of ["", "/products", "/sellers", "/contact"]) {
    for (const locale of routing.locales) {
      entries.push({
        url: `${SITE_URL}/${locale}${path}`,
        changeFrequency: "daily",
        priority: path === "" ? 1 : 0.8,
        alternates: languagesFor(path),
      });
    }
  }

  // Legal pages (terms, privacy, returns, delivery): they rarely change
  for (const path of ["/terms", "/privacy", "/returns", "/delivery"]) {
    for (const locale of routing.locales) {
      entries.push({
        url: `${SITE_URL}/${locale}${path}`,
        changeFrequency: "yearly",
        priority: 0.3,
        alternates: languagesFor(path),
      });
    }
  }

  // Category and sub-category pages
  const categories = await getCategories();
  const slugs = categories.flatMap((c) => [
    c.slug,
    ...(c.children ?? []).map((child) => child.slug),
  ]);
  for (const slug of slugs) {
    const path = `/products?category=${slug}`;
    for (const locale of routing.locales) {
      entries.push({
        url: `${SITE_URL}/${locale}${path}`,
        changeFrequency: "daily",
        priority: 0.7,
        alternates: languagesFor(path),
      });
    }
  }

  // Every active product (100 per request), safety cap of 50 pages
  let page = 1;
  let totalPages = 1;
  do {
    const { products, pagination } = await getProducts(
      `status=visible&limit=100&page=${page}`
    );

    for (const product of products) {
      const path = productPath(product);
      for (const locale of routing.locales) {
        entries.push({
          url: `${SITE_URL}/${locale}${path}`,
          lastModified: product.updatedAt,
          changeFrequency: "weekly",
          priority: 0.7,
          alternates: languagesFor(path),
        });
      }
    }

    totalPages = pagination?.totalPages ?? 1;
    page++;
  } while (page <= totalPages && page <= 50);

  // Every store page (24 per request), safety cap of 20 pages
  let sellerPage = 1;
  let sellerPages = 1;
  do {
    const { sellers, pagination } = await getSellers(
      `limit=24&page=${sellerPage}`
    );

    for (const seller of sellers) {
      const path = sellerPath(seller);
      for (const locale of routing.locales) {
        entries.push({
          url: `${SITE_URL}/${locale}${path}`,
          changeFrequency: "weekly",
          priority: 0.6,
          alternates: languagesFor(path),
        });
      }
    }

    sellerPages = pagination?.totalPages ?? 1;
    sellerPage++;
  } while (sellerPage <= sellerPages && sellerPage <= 20);

  return entries;
}
