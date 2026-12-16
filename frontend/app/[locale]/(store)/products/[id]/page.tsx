import { notFound, permanentRedirect } from "next/navigation";
import ProductDetailsContent from "./ProductDetailsContent";
import { getProduct } from "@/lib/server-api";
import { localeAlternates, SITE_URL, SITE_NAME } from "@/lib/seo";
import { productDescription } from "@/lib/product-text";
import { productName } from "@/lib/product-name";
import {
  extractProductId,
  productPath,
  productSegment,
  safeDecode,
} from "@/lib/product-url";

// NOTE: the folder is still called [id], but the value is now "name-slug-<id>"
type Props = { params: Promise<{ id: string; locale: string }> };

// getProduct() is cached, so generateMetadata and the page share one request
const loadProduct = async (segment: string) => {
  const id = extractProductId(segment);
  return id ? getProduct(id) : null;
};

export async function generateMetadata({ params }: Props) {
  const { id: segment, locale } = await params;
  const product = await loadProduct(segment);

  if (!product) {
    return { title: "Product not found", robots: { index: false } };
  }

  const path = productPath(product);

  const description = productDescription(product.description, locale).substring(
    0,
    160
  );
  const image = product.images?.[0];
  const title = productName(product, locale);

  return {
    title,
    description,
    alternates: localeAlternates(locale, path),
    openGraph: {
      title,
      description,
      type: "website",
      siteName: SITE_NAME,
      locale: locale === "ar" ? "ar_DZ" : locale === "fr" ? "fr_FR" : "en_US",
      url: `/${locale}${path}`,
      images: image ? [image] : [],
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: image ? [image] : [],
    },
  };
}

export default async function ProductDetailsPage({ params }: Props) {
  const { id: segment, locale } = await params;
  const product = await loadProduct(segment);

  // Real 404 for bad or deleted products (no more soft 404)
  if (!product) notFound();

  // ONE address per product. An old /products/<id> link, a product that was
  // renamed, or a wrong slug are all redirected (308) to the current address.
  if (safeDecode(segment) !== productSegment(product)) {
    permanentRedirect(`/${locale}${productPath(product)}`);
  }

  // Product structured data (rich results in Google).
  // The price is what the customer really pays: the sale price when there is one.
  const inStockVariants = (product.variants ?? []).filter(
    (v: any) => v.stock > 0
  );
  const price = inStockVariants.length
    ? Math.min(...inStockVariants.map((v: any) => v.discountedPrice ?? v.price))
    : product.discountedPrice ?? product.basePrice;

  const jsonLd: Record<string, unknown> = {
    "@context": "https://schema.org",
    "@type": "Product",
    name: productName(product, locale),
    description: productDescription(product.description, locale),
    image: product.images,
    category: product.category?.name?.en,
    offers: {
      "@type": "Offer",
      url: `${SITE_URL}/${locale}${productPath(product)}`,
      priceCurrency: "DZD",
      price,
      availability:
        inStockVariants.length > 0
          ? "https://schema.org/InStock"
          : "https://schema.org/OutOfStock",
    },
  };
  if (product.brand) jsonLd.brand = { "@type": "Brand", name: product.brand };
  if (product.numReviews > 0) {
    jsonLd.aggregateRating = {
      "@type": "AggregateRating",
      ratingValue: product.ratings,
      reviewCount: product.numReviews,
    };
  }

  return (
    <>
      <script
        type="application/ld+json"
        // "<" is escaped so product text can never close the script tag
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c"),
        }}
      />
      <ProductDetailsContent initialProduct={product} />
    </>
  );
}
