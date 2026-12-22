"use client";

import { useTranslations } from "next-intl";
import { useRef } from "react";
import { useParams } from "next/navigation";
import { useRouter } from "@/i18n/navigation";
import { Loader2, PackageX } from "lucide-react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { apiClient } from "@/lib/api-client";
import ProductForm from "@/components/dashboard/ProductForm";
import { makeSku } from "@/components/dashboard/VariantManager";
import type { ProductValues } from "@/lib/validations/product";

export default function EditProductPage() {
  const t = useTranslations("Dashboard.productEdit");
  const tc = useTranslations("Dashboard.common");
  const router = useRouter();
  const params = useParams();
  const id = params.id as string;
  const queryClient = useQueryClient();

  // The stock the seller SAW when the form opened (kept even if the page
  // refetches in the background), sent as `stockBase` on save
  const baseStock = useRef<Map<string, number> | null>(null);

  // Always fresh: the form is built from this data once
  const { data, isLoading, isError } = useQuery({
    queryKey: ["seller-product-edit", id],
    queryFn: () => apiClient(`/products/${id}`),
    staleTime: 0,
    gcTime: 0,
  });

  const handleSubmit = async (values: ProductValues) => {
    const variants = values.variants.map((variant) => {
      const before = baseStock.current?.get(variant.sku);
      return before === undefined ? variant : { ...variant, stockBase: before };
    });

    await apiClient(`/products/${id}`, {
      method: "PUT",
      body: JSON.stringify({ ...values, variants }),
    });

    queryClient.invalidateQueries({ queryKey: ["seller-products"] });
    queryClient.invalidateQueries({ queryKey: ["admin-products"] });
    queryClient.invalidateQueries({ queryKey: ["store-products"] });
    queryClient.invalidateQueries({ queryKey: ["product", id] });

    toast.success(t("updated"));
    router.push("/seller/products");
  };

  if (isLoading) {
    return (
      <div className="flex h-[60vh] items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  const product = data?.data?.product;

  if (isError || !product) {
    return (
      <div className="flex h-[60vh] flex-col items-center justify-center gap-3 text-muted-foreground">
        <PackageX className="h-12 w-12" />
        <p>{t("loadError")}</p>
      </div>
    );
  }

  if (baseStock.current === null) {
    baseStock.current = new Map<string, number>(
      (product.variants ?? []).map((v: any) => [v.sku, v.stock])
    );
  }

  const initialValues: ProductValues = {
    name: product.name,
    nameTranslations: {
      fr: product.nameTranslations?.fr ?? "",
      en: product.nameTranslations?.en ?? "",
    },
    description:
      typeof product.description === "string"
        ? { ar: product.description, fr: "", en: "" }
        : {
            ar: product.description?.ar ?? "",
            fr: product.description?.fr ?? "",
            en: product.description?.en ?? "",
          },
    category: product.category?._id ?? product.category,
    subCategory: product.subCategory?._id ?? product.subCategory ?? null,
    audience: product.audience ?? null,
    brand: product.brand ?? "",
    basePrice: product.basePrice,
    images: product.images || [],
    video: product.video?.url ? { url: product.video.url } : null,
    options: product.options || [],
    variants:
      product.variants?.length > 0
        ? product.variants.map((v: any) => ({
            ...v,
            attributes: v.attributes ?? {},
            images: v.images ?? [],
          }))
        : [
            {
              sku: makeSku(),
              attributes: {},
              price: product.basePrice,
              stock: 0,
              images: [],
            },
          ],
    // "out_of_stock" is automatic: in the form such a product is simply "active"
    status: product.status === "draft" ? "draft" : "active",
  };

  return (
    <ProductForm
      key={product._id}
      initialValues={initialValues}
      title={t("title")}
      subtitle={t("subtitle")}
      submitLabel={tc("saveEdits")}
      onSubmit={handleSubmit}
    />
  );
}
