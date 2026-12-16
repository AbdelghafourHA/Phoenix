"use client";

import { useParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { apiClient } from "@/lib/api-client";
import DeliveryCoverageEditor from "@/components/dashboard/DeliveryCoverageEditor";
import { useLocale } from "next-intl";

const OBJECT_ID = /^[a-f\d]{24}$/i;

// The super admin edits where ONE seller delivers (same editor as the seller's)
export default function AdminSellerDeliveryPage() {
  const t = useTranslations("Dashboard.delivery");
  const locale = useLocale();
  const params = useParams<{ id: string }>();
  const sellerId = String(params?.id ?? "");
  const valid = OBJECT_ID.test(sellerId);

  // Only to show the seller's name in the title
  const { data } = useQuery({
    queryKey: ["admin-seller-delivery-name", sellerId],
    queryFn: async () =>
      (await apiClient(`/shipping/admin/sellers/${sellerId}`)).data as {
        sellerName?: string;
      },
    enabled: valid,
    staleTime: 60_000,
    retry: false,
  });

  const BackIcon = locale === "ar" ? ArrowRight : ArrowLeft;

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div>
        <Link
          href="/admin/sellers"
          className="mb-3 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
        >
          <BackIcon className="h-4 w-4" />
          {t("backToSellers")}
        </Link>
        <h1 className="text-2xl font-bold tracking-tight">
          {data?.sellerName
            ? t("adminTitle", { name: data.sellerName })
            : t("title")}
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {t("adminSubtitle")}
        </p>
      </div>

      {valid ? (
        <DeliveryCoverageEditor
          endpoint={`/shipping/admin/sellers/${sellerId}`}
          queryKey={["admin-seller-delivery", sellerId]}
        />
      ) : (
        <p className="text-sm text-destructive">{t("loadError")}</p>
      )}
    </div>
  );
}
