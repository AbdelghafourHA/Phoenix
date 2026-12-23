import type { MetadataRoute } from "next";
import { SITE_URL, IS_INDEXABLE } from "@/lib/seo";

export default function robots(): MetadataRoute.Robots {
  // A test copy (localhost, *.vercel.app...) must stay out of Google
  if (!IS_INDEXABLE) {
    return { rules: { userAgent: "*", disallow: "/" } };
  }

  return {
    rules: {
      userAgent: "*",
      allow: "/",
      // Dashboards are private. Login/register/cart stay crawlable on purpose,
      // so Google can SEE their noindex tag (see part 8).
      disallow: [
        "/api/",
        "/*/admin/",
        "/*/admin$",
        "/*/seller/",
        "/*/seller$",
      ],
    },
    // The index of the sitemaps (pages + products, 2 000 products per file)
    sitemap: `${SITE_URL}/sitemap.xml`,
  };
}
