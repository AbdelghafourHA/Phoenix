"use client";

import { useRouter } from "@/i18n/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { apiClient } from "@/lib/api-client";
import ProductForm from "@/components/dashboard/ProductForm";
import type { ProductValues } from "@/lib/validations/product";

export default function NewProductPage() {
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

    toast.success("تم إضافة المنتج بنجاح!");
    router.push("/seller/products");
  };

  return (
    <ProductForm
      title="إضافة منتج جديد"
      subtitle="أضف تفاصيل منتجك لبدء البيع."
      submitLabel="حفظ المنتج"
      onSubmit={handleSubmit}
    />
  );
}
