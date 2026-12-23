import { getTranslations, setRequestLocale } from "next-intl/server";
import { Flame, PackageX } from "lucide-react";
import { Link } from "@/i18n/navigation";
import HeroSlider from "@/components/home/HeroSlider";
import CategoryTiles from "@/components/home/CategoryTiles";
import BestSellers from "@/components/home/BestSellers";
import SectionHeader from "@/components/home/SectionHeader";
import Reveal from "@/components/shared/Reveal";
import JsonLd from "@/components/seo/JsonLd";
import ProductGrid from "@/components/shared/ProductGrid";
import ProductCard, { type Product } from "@/components/shared/ProductCard";
import { buttonVariants } from "@/components/ui/button";
import {
  getCategories,
  getFeaturedSellers,
  getHero,
  getProducts,
} from "@/lib/server-api";
import { toHeroViews } from "@/lib/hero";
import { localeAlternates, SITE_NAME, SITE_URL } from "@/lib/seo";
import { cn } from "@/lib/utils";

export const revalidate = 60;

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  return { alternates: localeAlternates(locale) };
}

// Each section fetches 10 products and the grid shows as many as fill its rows:
// phones 6 (3 rows of 2), tablets 6 (2 rows of 3), laptops 8 (2 rows of 4),
// large screens 10 (2 rows of 5). The rest are hidden by CSS, not re-fetched.
const visibleFrom = (index: number) =>
  index >= 8 ? "hidden xl:block" : index >= 6 ? "hidden lg:block" : "";

function ProductSection({
  products,
  children,
}: {
  products: Product[];
  children: React.ReactNode;
}) {
  return (
    <>
      {children}
      <ProductGrid>
        {products.map((product, index) => (
          <div key={product._id} className={cn("min-w-0", visibleFrom(index))}>
            <ProductCard product={product} />
          </div>
        ))}
      </ProductGrid>
    </>
  );
}

export default async function HomePage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;

  setRequestLocale(locale);

  const t = await getTranslations("Home");

  // Everything is requested at the same time
  const [dealsRes, featuredRes, latestRes, categories, sellers, hero] =
    await Promise.all([
      getProducts("status=active&onSale=true&limit=10"),
      getProducts("status=active&isFeatured=true&limit=12"),
      getProducts("status=active&limit=16"),
      getCategories(),
      getFeaturedSellers(4),
      getHero().catch(() => null),
    ]);

  // Main and sub-category slugs, so a slide button can open either
  const categorySlugs = categories.flatMap((category) => [
    category.slug,
    ...(category.children ?? []).map((child) => child.slug),
  ]);
  const heroSlides = hero
    ? toHeroViews(hero.slides, locale, categorySlugs)
    : [];

  // A product appears in ONE section only (deals first, then featured, then new)
  const seen = new Set<string>();
  const unique = (list: Product[]) =>
    list.filter((p) => !seen.has(p._id) && !!seen.add(p._id)).slice(0, 10);

  const deals = unique(dealsRes.products);
  const featured = unique(featuredRes.products);
  const latest = unique(latestRes.products);
  const hasProducts = deals.length + featured.length + latest.length > 0;

  // Who we are (name + logo for Google's knowledge panel) and a search box
  // for the store in the results
  const jsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Organization",
        "@id": `${SITE_URL}/#organization`,
        name: SITE_NAME,
        url: SITE_URL,
        logo: `${SITE_URL}/phoenix.png`,
      },
      {
        "@type": "WebSite",
        "@id": `${SITE_URL}/#website`,
        name: SITE_NAME,
        url: `${SITE_URL}/${locale}`,
        inLanguage: locale,
        publisher: { "@id": `${SITE_URL}/#organization` },
        potentialAction: {
          "@type": "SearchAction",
          target: `${SITE_URL}/${locale}/products?search={search_term_string}`,
          "query-input": "required name=search_term_string",
        },
      },
    ],
  };

  return (
    <div className="flex flex-col gap-10 pb-12 md:gap-20 md:pb-24">
      <JsonLd data={jsonLd} />

      {/* Above the fold: no entrance animation, it must appear instantly */}
      <HeroSlider
        categorySlugs={categorySlugs}
        slides={heroSlides}
        autoplayMs={hero ? hero.autoplaySeconds * 1000 : undefined}
      />

      <Reveal delay={60}>
        <CategoryTiles categories={categories} />
      </Reveal>

      {deals.length > 0 && (
        <Reveal>
          <section className="container mx-auto px-3 sm:px-4 md:px-6">
            <div className="rounded-[28px] bg-peach p-4 sm:p-6 md:rounded-[40px] md:p-10">
              <ProductSection products={deals}>
                <SectionHeader
                  icon={
                    <Flame
                      className="h-6 w-6 text-accent md:h-7 md:w-7"
                      aria-hidden="true"
                    />
                  }
                  title={t("deals")}
                  subtitle={t("dealsSub")}
                  href="/products"
                  viewAll={t("viewAll")}
                />
              </ProductSection>
            </div>
          </section>
        </Reveal>
      )}

      {featured.length > 0 && (
        <Reveal>
          <section className="container mx-auto px-3 sm:px-4 md:px-6">
            <ProductSection products={featured}>
              <SectionHeader
                title={t("featured")}
                subtitle={t("featuredSub")}
                href="/products"
                viewAll={t("viewAll")}
              />
            </ProductSection>
          </section>
        </Reveal>
      )}

      <Reveal>
        <BestSellers sellers={sellers} />
      </Reveal>

      {latest.length > 0 && (
        <Reveal>
          <section className="container mx-auto px-3 sm:px-4 md:px-6">
            <ProductSection products={latest}>
              <SectionHeader
                title={t("newArrivals")}
                subtitle={t("newArrivalsSub")}
                href="/products"
                viewAll={t("viewAll")}
              />
            </ProductSection>

            <div className="mt-6 flex justify-center md:mt-8">
              <Link
                href="/products"
                className={buttonVariants({
                  variant: "outline",
                  size: "lg",
                  className:
                    "h-12 w-full rounded-full bg-white px-10 font-semibold shadow-card hover:bg-night hover:text-white sm:w-auto",
                })}
              >
                {t("browseAll")}
              </Link>
            </div>
          </section>
        </Reveal>
      )}

      {!hasProducts && (
        <section className="container mx-auto px-3 sm:px-4 md:px-6">
          <div className="flex flex-col items-center justify-center rounded-[28px] border border-dashed border-border bg-white py-16 text-center">
            <PackageX className="mb-4 h-12 w-12 text-muted-foreground" />
            <p className="text-lg font-medium text-muted-foreground">
              {t("noProducts")}
            </p>
          </div>
        </section>
      )}
    </div>
  );
}
