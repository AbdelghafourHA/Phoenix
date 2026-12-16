"use client";

import { useTranslations } from "next-intl";
import DeliveryCoverageEditor from "@/components/dashboard/DeliveryCoverageEditor";

export default function SellerDeliveryPage() {
  const t = useTranslations("Dashboard.delivery");

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">{t("title")}</h1>
        <p className="mt-1 text-sm text-muted-foreground">{t("subtitle")}</p>
      </div>

      <DeliveryCoverageEditor
        endpoint="/shipping/seller"
        queryKey={["seller-delivery"]}
      />
    </div>
  );
}
