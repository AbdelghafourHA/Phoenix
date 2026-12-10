import { Suspense } from "react";
import { getTranslations } from "next-intl/server";
import { Loader2 } from "lucide-react";
import SellersContent from "../SellersContent";
import { getSellers, getCategories } from "@/lib/server-api";
import { parseSellerParams, buildSellerQuery } from "@/lib/seller-list";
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
  const t = await getTranslations({ locale, namespace: "Sellers" });
  const { search } = parseSellerParams((key) => first(sp[key]));

  return {
    title: t("title"),
    description: t("subtitle"),
    // Every filtered version of the list points to the plain /sellers address
    alternates: localeAlternates(locale, "/sellers"),
    openGraph: { title: t("title"), description: t("subtitle") },
    // Search results are thin duplicate pages: keep them out of Google
    ...(search ? { robots: { index: false, follow: true } } : {}),
  };
}

export default async function SellersPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const sp = await searchParams;

  const listParams = parseSellerParams((key) => first(sp[key]));
  const [{ sellers, pagination }, categories] = await Promise.all([
    getSellers(buildSellerQuery(listParams)),
    getCategories(),
  ]);

  // If the server request failed, send nothing and let the browser fetch
  const initialData = pagination
    ? { status: "success", data: { sellers }, pagination }
    : undefined;

  return (
    <Suspense
      fallback={
        <div className="flex justify-center items-center min-h-[60vh]">
          <Loader2 className="h-12 w-12 animate-spin text-primary" />
        </div>
      }
    >
      <SellersContent
        initialParams={listParams}
        initialData={initialData}
        initialCategories={categories}
      />
    </Suspense>
  );
}
