import { getTranslations } from "next-intl/server";
import { SellerPageSkeleton } from "@/components/shared/skeletons";

// Shown while the page is being prepared (inside the layout: the header and
// the footer stay on screen)
export default async function Loading() {
  const t = await getTranslations("Loading");
  return <SellerPageSkeleton label={t("text")} />;
}
