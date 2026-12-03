import { getTranslations } from "next-intl/server";
import SectionHeader from "@/components/home/SectionHeader";
import SellerCard, { type SellerSummary } from "@/components/shared/SellerCard";

// Server component: the stores are in the page HTML (good for Google and for
// speed) and there is no animation on the cards.
export default async function BestSellers({
  sellers,
}: {
  sellers: SellerSummary[];
}) {
  if (sellers.length === 0) return null;

  const t = await getTranslations("Home");

  return (
    <section className="container mx-auto px-3 sm:px-4 md:px-6">
      <SectionHeader
        title={t("bestSellers")}
        subtitle={t("bestSellersSub")}
        href="/sellers"
        viewAll={t("viewAll")}
      />

      <div className="grid grid-cols-2 gap-2.5 sm:gap-4 md:grid-cols-4 lg:gap-5">
        {sellers.slice(0, 4).map((seller) => (
          <SellerCard key={seller._id} seller={seller} />
        ))}
      </div>
    </section>
  );
}
