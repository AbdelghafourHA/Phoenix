import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/seo";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      // Dashboards are private. Login/register/cart stay crawlable on purpose,
      // so Google can SEE their noindex tag (see part 8).
      disallow: ["/*/admin/", "/*/admin$", "/*/seller/", "/*/seller$"],
    },
    sitemap: `${SITE_URL}/sitemap.xml`,
  };
}
