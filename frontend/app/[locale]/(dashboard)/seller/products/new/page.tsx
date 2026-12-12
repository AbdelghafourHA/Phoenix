"use client";

import { useTranslations } from "next-intl";
import { useRouter } from "@/i18n/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { apiClient } from "@/lib/api-client";
import ProductForm from "@/components/dashboard/ProductForm";
import type { ProductValues } from "@/lib/validations/product";

export default function NewProductPage() {
  const t = useTranslations("Dashboard.productNew");
  const tc = useTranslations("Dashboard.common");
  const router = useRouter();
  const queryClient = useQueryClient();

  const handleSubmit = async (values: ProductValues) => {
    await apiClient("/products", {
      method: "POST",
      body: JSON.stringify(values),
    });

    // Without this, the products list keeps showing its cached copy
    queryClient.invalidateQueries({ queryKey: ["seller-products"] });
    queryClient.invalidateQueries({ queryKey: ["admin-products"] });
    queryClient.invalidateQueries({ queryKey: ["store-products"] });

    toast.success(t("created"));
    router.push("/seller/products");
  };

  return (
    <ProductForm
      title={tc("addProduct")}
      subtitle={t("subtitle")}
      submitLabel={t("submit")}
      onSubmit={handleSubmit}
    />
  );
}
