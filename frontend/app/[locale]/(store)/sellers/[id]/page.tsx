import { Suspense } from "react";
import Image from "next/image";
import { notFound, permanentRedirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { ArrowLeft, CalendarDays, Star, Store } from "lucide-react";
import { Link } from "@/i18n/navigation";
import ProductsContent from "../../products/ProductsContent";
import { ProductGridSkeleton } from "@/components/shared/skeletons";
import { getSeller, getProducts, getCategories } from "@/lib/server-api";
import { parseListParams, buildListQuery } from "@/lib/product-list";
import { extractSellerId, sellerPath, sellerSegment } from "@/lib/seller-url";
import { safeDecode } from "@/lib/product-url";
import JsonLd from "@/components/seo/JsonLd";
import { breadcrumbJsonLd, localeAlternates, SITE_URL } from "@/lib/seo";

// NOTE: the folder is called [id], but the value is "store-name-<id>"
type SearchParams = Record<string, string | string[] | undefined>;
type Props = {
  params: Promise<{ id: string; locale: string }>;
  searchParams: Promise<SearchParams>;
};

const first = (v: string | string[] | undefined) =>
  Array.isArray(v) ? v[0] : v;

// getSeller() is cached, so generateMetadata and the page share one request
const loadSeller = async (segment: string) => {
  const id = extractSellerId(segment);
  return id ? getSeller(id) : null;
};

export async function generateMetadata({ params, searchParams }: Props) {
  const { id: segment, locale } = await params;
  const sp = await searchParams;
  const seller = await loadSeller(segment);

  if (!seller) {
    return { title: "Store not found", robots: { index: false } };
  }

  const t = await getTranslations({ locale, namespace: "Sellers.page" });
  const description = t("metaDescription", {
    name: seller.name,
    count: seller.productCount,
  });
  const path = sellerPath(seller);

  return {
    title: seller.name,
    description,
    // Every filtered version of the store points to the plain store address
    alternates: localeAlternates(locale, path),
    openGraph: {
      title: seller.name,
      description,
      url: `/${locale}${path}`,
      ...(seller.image ? { images: [{ url: seller.image }] } : {}),
    },
    // Search results inside a store are thin duplicate pages
    ...(first(sp.search) ? { robots: { index: false, follow: true } } : {}),
  };
}

export default async function SellerPage({ params, searchParams }: Props) {
  const { id: segment, locale } = await params;
  const sp = await searchParams;

  const seller = await loadSeller(segment);
  // Real 404: unknown store, or a store with nothing to show
  if (!seller) notFound();

  // ONE address per store: an old /sellers/<id> link, a renamed store or a
  // wrong slug are redirected (308) to the current address, filters kept
  if (safeDecode(segment) !== sellerSegment(seller)) {
    const qs = new URLSearchParams();
    for (const [key, value] of Object.entries(sp)) {
      const single = first(value);
      if (single) qs.set(key, single);
    }
    const query = qs.toString();
    permanentRedirect(
      `/${locale}${sellerPath(seller)}${query ? `?${query}` : ""}`
    );
  }

  const t = await getTranslations({ locale, namespace: "Sellers.page" });
  const tc = await getTranslations({ locale, namespace: "Sellers.card" });
  const tFooter = await getTranslations({ locale, namespace: "Footer" });

  // "March 2025" (Western digits in every language, like the rest of the site)
  const memberSince = new Intl.DateTimeFormat(`${locale}-u-nu-latn`, {
    month: "long",
    year: "numeric",
  }).format(new Date(seller.memberSince));

  // The store's products: same grid and filters as the store, for ONE seller
  const listParams = parseListParams((key) => first(sp[key]));
  const [{ products, pagination }, categories] = await Promise.all([
    getProducts(buildListQuery(listParams, { sellerId: seller._id })),
    getCategories(),
  ]);
  const initialData = pagination
    ? { status: "success", data: { products }, pagination }
    : undefined;

  const jsonLd: Record<string, unknown> = {
    "@context": "https://schema.org",
    "@type": "Store",
    name: seller.name,
    url: `${SITE_URL}/${locale}${sellerPath(seller)}`,
  };
  if (seller.image) jsonLd.image = seller.image;
  if (seller.rating !== null && seller.reviewCount > 0) {
    jsonLd.aggregateRating = {
      "@type": "AggregateRating",
      ratingValue: seller.rating,
      reviewCount: seller.reviewCount,
      bestRating: 5,
      worstRating: 1,
    };
  }

  return (
    <>
      <JsonLd data={jsonLd} />
      <JsonLd
        data={breadcrumbJsonLd([
          { name: tFooter("home"), url: `/${locale}` },
          { name: tFooter("sellers"), url: `/${locale}/sellers` },
          { name: seller.name },
        ])}
      />

      {/* Store header */}
      <section className="anim-up container mx-auto px-4 md:px-6 pt-6 md:pt-10">
        <Link
          href="/sellers"
          className="mb-4 inline-flex items-center gap-1.5 text-sm text-muted-foreground transition-colors hover:text-primary"
        >
          <ArrowLeft className="h-4 w-4 rtl:rotate-180" aria-hidden="true" />
          {t("backToStores")}
        </Link>

        <div className="relative flex flex-col items-center gap-5 overflow-hidden rounded-[28px] bg-night p-6 text-white shadow-lift sm:flex-row sm:items-center sm:gap-8 sm:rounded-[36px] sm:p-10">
          {/* soft flame glow behind the logo */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -start-16 -top-24 h-64 w-64 rounded-full bg-primary/35 blur-3xl"
          />
          {/* Logo (first letter when there is no picture) */}
          <div className="relative h-24 w-24 shrink-0 overflow-hidden rounded-full bg-night ring-4 ring-gold/70 sm:h-28 sm:w-28">
            {seller.image ? (
              <Image
                src={seller.image}
                alt=""
                fill
                priority
                sizes="112px"
                className="object-cover"
              />
            ) : (
              <div
                aria-hidden="true"
                className="flex h-full w-full items-center justify-center bg-peach text-4xl font-bold text-primary"
              >
                {seller.name.charAt(0).toUpperCase()}
              </div>
            )}
          </div>

          <div className="relative flex min-w-0 flex-col items-center gap-3 text-center sm:items-start sm:text-start">
            <div className="flex flex-wrap items-center justify-center gap-2 sm:justify-start">
              <h1 className="text-3xl font-bold text-white sm:text-4xl">
                {seller.name}
              </h1>
              {seller.isFeatured && (
                <span className="inline-flex items-center gap-1 rounded-full bg-amber/15 px-2.5 py-1 text-xs font-bold text-amber">
                  <Star className="h-3.5 w-3.5 fill-amber" aria-hidden="true" />
                  {tc("featured")}
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-sm text-white/70 sm:justify-start">
              <span className="inline-flex items-center gap-1.5">
                <Store className="h-4 w-4" aria-hidden="true" />
                {tc("products", { count: seller.productCount })}
              </span>

              {seller.rating !== null ? (
                <span
                  className="inline-flex items-center gap-1 font-semibold text-white"
                  aria-label={tc("ratingLabel", {
                    rating: seller.rating.toFixed(1),
                    count: seller.reviewCount,
                  })}
                >
                  <Star
                    className="h-4 w-4 fill-amber text-amber"
                    aria-hidden="true"
                  />
                  {seller.rating.toFixed(1)}
                  <span className="font-normal text-white/70">
                    ({t("reviews", { count: seller.reviewCount })})
                  </span>
                </span>
              ) : (
                <span>{tc("noRating")}</span>
              )}

              <span className="inline-flex items-center gap-1.5">
                <CalendarDays className="h-4 w-4" aria-hidden="true" />
                {t("memberSince", { date: memberSince })}
              </span>
            </div>
          </div>
        </div>
      </section>

      <h2 className="sr-only">{t("productsHeading")}</h2>

      {/* The store's products */}
      <Suspense
        fallback={
          <div className="container mx-auto px-4 md:px-6">
            <ProductGridSkeleton count={10} />
          </div>
        }
      >
        <ProductsContent
          initialParams={listParams}
          initialData={initialData}
          initialCategories={categories}
          sellerId={seller._id}
          hideHeader
          allowedCategoryIds={seller.categoryIds}
        />
      </Suspense>
    </>
  );
}
