import LegalPage, { getLegalMeta } from "@/components/legal/LegalPage";
import { localeAlternates } from "@/lib/seo";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  return {
    ...(await getLegalMeta(locale, "returns")),
    alternates: localeAlternates(locale, "/returns"),
  };
}

export default async function ReturnsPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  return <LegalPage locale={locale} slug="returns" />;
}
