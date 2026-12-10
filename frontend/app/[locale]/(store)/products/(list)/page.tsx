import { Suspense } from "react";
import { getTranslations } from "next-intl/server";
import { Loader2 } from "lucide-react";
import ProductsContent from "../ProductsContent";
import { getProducts, getCategories } from "@/lib/server-api";
import { findCategory, categoryName } from "@/lib/categories";
import { parseListParams, buildListQuery } from "@/lib/product-list";
import { localeAlternates } from "@/lib/seo";

type SearchParams = Record<string, string | string[] | undefined>;

const first = (v: string | string[] | undefined) =>
  Array.isArray(v) ? v[0] : v;

export async function generateMetadata({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<SearchParams>;
}) {
  const { locale } = await params;
  const sp = await searchParams;
  const t = await getTranslations({ locale, namespace: "Products" });

  let title = t("title");
  let path = "/products";

  // A category page gets its own title and its own canonical address
  const { category } = parseListParams((key) => first(sp[key]));
  if (category !== "all") {
    const found = findCategory(await getCategories(), category);
    if (found) {
      title = found.sub
        ? `${categoryName(found.sub, locale)} · ${categoryName(
            found.main,
            locale
          )}`
        : categoryName(found.main, locale);
      path = `/products?category=${category}`;
    }
  }

  const hasFilters = ["search", "brand", "audience", "sort", "page"].some(
    (key) => Boolean(sp[key])
  );

  return {
    title,
    description: t("subtitle"),
    alternates: localeAlternates(locale, path),
    openGraph: { title, description: t("subtitle") },
    ...(hasFilters ? { robots: { index: false, follow: true } } : {}),
  };
}

export default async function ProductsPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const sp = await searchParams;

  const listParams = parseListParams((key) => first(sp[key]));
  const [{ products, pagination }, categories] = await Promise.all([
    getProducts(buildListQuery(listParams)),
    getCategories(),
  ]);

  // If the server request failed, send nothing and let the browser fetch
  const initialData = pagination
    ? { status: "success", data: { products }, pagination }
    : undefined;

  return (
    <Suspense
      fallback={
        <div className="flex justify-center items-center min-h-[60vh]">
          <Loader2 className="h-12 w-12 animate-spin text-primary" />
        </div>
      }
    >
      <ProductsContent
        initialParams={listParams}
        initialData={initialData}
        initialCategories={categories}
      />
    </Suspense>
  );
}
