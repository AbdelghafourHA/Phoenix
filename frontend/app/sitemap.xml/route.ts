import { getSitemapProducts } from "@/lib/server-api";
import { SITE_URL } from "@/lib/seo";
import {
  PRODUCTS_PER_SITEMAP,
  buildSitemapIndex,
  sitemapUnavailable,
  xmlResponse,
} from "@/lib/sitemap-xml";

// /sitemap.xml = the LIST of sitemap files:
//   /sitemaps/pages.xml        store pages, categories, stores
//   /sitemaps/products-1.xml   products 1 - 2 000
//   /sitemaps/products-2.xml   products 2 001 - 4 000 ...
// (one file per 2 000 products, so the shop can grow to hundreds of thousands)
export async function GET() {
  try {
    // limit=1: we only want the total number of products
    const { pagination } = await getSitemapProducts(1, 1);
    const total = pagination?.total ?? 0;
    const productFiles = Math.ceil(total / PRODUCTS_PER_SITEMAP);

    return xmlResponse(
      buildSitemapIndex([
        { loc: `${SITE_URL}/sitemaps/pages.xml` },
        ...Array.from({ length: productFiles }, (_, index) => ({
          loc: `${SITE_URL}/sitemaps/products-${index + 1}.xml`,
        })),
      ])
    );
  } catch {
    return sitemapUnavailable();
  }
}
