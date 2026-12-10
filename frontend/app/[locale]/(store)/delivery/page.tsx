import LegalPage, { getLegalMeta } from "@/components/legal/LegalPage";
import { localeAlternates } from "@/lib/seo";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  return {
    ...(await getLegalMeta(locale, "delivery")),
    alternates: localeAlternates(locale, "/delivery"),
  };
}

export default async function DeliveryPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  return <LegalPage locale={locale} slug="delivery" />;
}
