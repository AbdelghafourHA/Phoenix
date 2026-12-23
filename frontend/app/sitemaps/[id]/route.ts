import { getCategories, getSellers, getSitemapProducts } from "@/lib/server-api";
import { productPath } from "@/lib/product-url";
import { sellerPath } from "@/lib/seller-url";
import {
  PRODUCTS_PER_SITEMAP,
  buildUrlSet,
  sitemapUnavailable,
  xmlResponse,
  type SitemapPage,
} from "@/lib/sitemap-xml";

// The files listed by /sitemap.xml: "pages.xml" and "products-<n>.xml"
type Context = { params: Promise<{ id: string }> };

// Static pages, categories and stores
async function pagesSitemap(): Promise<SitemapPage[]> {
  const pages: SitemapPage[] = [
    "",
    "/products",
    "/sellers",
    "/contact",
    "/terms",
    "/privacy",
    "/returns",
    "/delivery",
  ].map((path) => ({ path }));

  // Category and sub-category pages
  const categories = await getCategories();
  for (const category of categories) {
    for (const slug of [
      category.slug,
      ...(category.children ?? []).map((child) => child.slug),
    ]) {
      pages.push({ path: `/products?category=${encodeURIComponent(slug)}` });
    }
  }

  // Every store (24 per request), safety cap of 100 requests
  let page = 1;
  let totalPages = 1;
  do {
    const { sellers, pagination } = await getSellers(`limit=24&page=${page}`);
    for (const seller of sellers) pages.push({ path: sellerPath(seller) });
    totalPages = pagination?.totalPages ?? 1;
    page++;
  } while (page <= totalPages && page <= 100);

  return pages;
}

export async function GET(_request: Request, { params }: Context) {
  const { id: raw } = await params;
  const id = raw.replace(/\.xml$/, "");

  try {
    if (id === "pages") {
      return xmlResponse(buildUrlSet(await pagesSitemap()));
    }

    const match = /^products-(\d{1,4})$/.exec(id);
    const number = match ? Number(match[1]) : 0;
    if (number >= 1) {
      const { products } = await getSitemapProducts(
        number,
        PRODUCTS_PER_SITEMAP
      );
      // A file past the last product does not exist
      if (products.length === 0 && number > 1) {
        return new Response("Not found", { status: 404 });
      }
      return xmlResponse(
        buildUrlSet(
          products.map(
            (product: { _id: string; name: string; updatedAt?: string }) => ({
              path: productPath(product),
              lastModified: product.updatedAt,
            })
          )
        )
      );
    }

    return new Response("Not found", { status: 404 });
  } catch {
    return sitemapUnavailable();
  }
}
