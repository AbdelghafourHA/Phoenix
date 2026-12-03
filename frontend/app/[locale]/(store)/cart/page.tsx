import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import CartContent from "./CartContent";
export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "Navbar" });
  return { title: t("cart"), robots: { index: false, follow: true } };
}

export default function CartPage() {
  return <CartContent />;
}
