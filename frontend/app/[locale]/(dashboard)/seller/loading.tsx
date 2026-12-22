import { getTranslations } from "next-intl/server";
import { DashboardSkeleton } from "@/components/shared/skeletons";

// Shown while the page is being prepared (inside the layout: the header and
// the footer stay on screen)
export default async function Loading() {
  const t = await getTranslations("Loading");
  return <DashboardSkeleton label={t("text")} />;
}
