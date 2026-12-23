import { notFound, permanentRedirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import ProductDetailsContent from "./ProductDetailsContent";
import JsonLd from "@/components/seo/JsonLd";
import { getProduct } from "@/lib/server-api";
import {
  breadcrumbJsonLd,
  localeAlternates,
  SITE_URL,
  SITE_NAME,
} from "@/lib/seo";
import { categoryName } from "@/lib/categories";
import { videoPlayUrl, videoPosterUrl } from "@/lib/cloudinary-video";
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
  const url = `${SITE_URL}/${locale}${productPath(product)}`;
  const title = productName(product, locale);
  const description = productDescription(product.description, locale);

  const inStockVariants = (product.variants ?? []).filter(
    (v: any) => v.stock > 0
  );
  // Sold out: the price shown is still the price of its variants
  const pricedVariants = inStockVariants.length
    ? inStockVariants
    : product.variants ?? [];
  const prices: number[] = pricedVariants.length
    ? pricedVariants.map((v: any) => v.discountedPrice ?? v.price)
    : [product.discountedPrice ?? product.basePrice];
  const lowPrice = Math.min(...prices);
  const highPrice = Math.max(...prices);

  const offerCommon: Record<string, unknown> = {
    url,
    priceCurrency: "DZD",
    availability:
      inStockVariants.length > 0
        ? "https://schema.org/InStock"
        : "https://schema.org/OutOfStock",
    itemCondition: "https://schema.org/NewCondition",
  };
  if (product.sellerId?.name) {
    offerCommon.seller = { "@type": "Organization", name: product.sellerId.name };
  }
  // A sale that ends: Google can show the price as long as it is valid
  const saleEnd = product.discount?.endsAt
    ? new Date(product.discount.endsAt)
    : null;
  if (saleEnd && saleEnd.getTime() > Date.now()) {
    offerCommon.priceValidUntil = saleEnd.toISOString().slice(0, 10);
  }

  const jsonLd: Record<string, unknown> = {
    "@context": "https://schema.org",
    "@type": "Product",
    name: title,
    url,
    sku: product.variants?.[0]?.sku || product._id,
    image: product.images,
    // The variants have different prices: Google shows "from <lowest price>"
    offers:
      lowPrice === highPrice
        ? { "@type": "Offer", price: lowPrice, ...offerCommon }
        : {
            "@type": "AggregateOffer",
            lowPrice,
            highPrice,
            offerCount: Math.max(inStockVariants.length, 1),
            ...offerCommon,
          },
  };
  if (description) jsonLd.description = description;
  if (product.category?.name?.en) jsonLd.category = product.category.name.en;
  if (product.brand) jsonLd.brand = { "@type": "Brand", name: product.brand };

  // The product video (a page with a video can get a video result in Google)
  const uploadDate = product.createdAt ?? product.updatedAt;
  if (product.video?.url && uploadDate) {
    const poster = videoPosterUrl(product.video.url);
    if (poster) {
      jsonLd.video = {
        "@type": "VideoObject",
        name: title,
        description: description || title,
        thumbnailUrl: poster,
        contentUrl: videoPlayUrl(product.video.url),
        uploadDate,
        ...(product.video.duration > 0
          ? { duration: `PT${Math.round(product.video.duration)}S` }
          : {}),
      };
    }
  }

  // Only real reviews: never invent a rating (Google punishes fake ones)
  if (product.numReviews > 0) {
    jsonLd.aggregateRating = {
      "@type": "AggregateRating",
      ratingValue: product.ratings,
      reviewCount: product.numReviews,
      bestRating: 5,
      worstRating: 1,
    };
  }

  // Home > Products > Category > Sub-category > Product
  const tFooter = await getTranslations({ locale, namespace: "Footer" });
  const asCategory = (value: any) =>
    value && typeof value === "object" && value.slug && value.name
      ? { name: categoryName(value, locale), slug: String(value.slug) }
      : null;
  const crumbs: { name: string; url?: string }[] = [
    { name: tFooter("home"), url: `/${locale}` },
    { name: tFooter("products"), url: `/${locale}/products` },
  ];
  for (const node of [asCategory(product.category), asCategory(product.subCategory)]) {
    if (node) {
      crumbs.push({
        name: node.name,
        url: `/${locale}/products?category=${encodeURIComponent(node.slug)}`,
      });
    }
  }
  crumbs.push({ name: title });

  return (
    <>
      <JsonLd data={jsonLd} />
      <JsonLd data={breadcrumbJsonLd(crumbs)} />
      <ProductDetailsContent initialProduct={product} />
    </>
  );
}
