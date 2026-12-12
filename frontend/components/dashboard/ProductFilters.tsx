"use client";

import { useLocale, useTranslations } from "next-intl";
import { useQuery } from "@tanstack/react-query";
import { Percent, X } from "lucide-react";
import { apiClient } from "@/lib/api-client";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { categoryName, type CategoryNode } from "@/lib/categories";

export interface ProductFilterValues {
  category: string; // "all", or a category / sub-category slug
  status: string; // "all" | "active" | "draft" | "out_of_stock"
  stock: string; // "all" | "in" | "low" | "out"
  onSale: boolean;
}

export const DEFAULT_FILTERS: ProductFilterValues = {
  category: "all",
  status: "all",
  stock: "all",
  onSale: false,
};

export const hasActiveFilters = (filters: ProductFilterValues) =>
  filters.category !== "all" ||
  filters.status !== "all" ||
  filters.stock !== "all" ||
  filters.onSale;

// The filter part of the products API query string (it always includes status)
export function filtersToQuery(filters: ProductFilterValues): string {
  const qs = new URLSearchParams({ status: filters.status });
  if (filters.category !== "all") qs.set("category", filters.category);
  if (filters.stock !== "all") qs.set("stock", filters.stock);
  if (filters.onSale) qs.set("onSale", "true");
  return qs.toString();
}

const TRIGGER_CLASS =
  "w-full sm:w-auto sm:min-w-40 bg-white data-[size=default]:h-10";

interface ProductFiltersProps {
  value: ProductFilterValues;
  onChange: (next: ProductFilterValues) => void;
}

export default function ProductFilters({
  value,
  onChange,
}: ProductFiltersProps) {
  const t = useTranslations("Dashboard.filters");
  const tc = useTranslations("Dashboard.common");
  const locale = useLocale();

  const STATUS_ITEMS = [
    { value: "all", label: tc("allStatuses") },
    { value: "active", label: tc("statusActive") },
    { value: "draft", label: tc("statusDraft") },
    { value: "out_of_stock", label: tc("statusOutOfStock") },
  ];

  const STOCK_ITEMS = [
    { value: "all", label: t("allStock") },
    { value: "in", label: t("inStock") },
    { value: "low", label: tc("lowStock") },
    { value: "out", label: tc("notAvailable") },
  ];

  // Same query key as the product form, so the tree is fetched once
  const { data } = useQuery({
    queryKey: ["categories"],
    queryFn: () => apiClient("/categories"),
    staleTime: 5 * 60 * 1000,
  });
  const tree: CategoryNode[] = data?.data?.categories ?? [];

  const categoryItems = [
    { value: "all", label: t("allCategories") },
    ...tree.flatMap((main) => [
      { value: main.slug, label: categoryName(main, locale) },
      ...(main.children ?? []).map((sub) => ({
        value: sub.slug,
        label: `${categoryName(main, locale)} / ${categoryName(sub, locale)}`,
      })),
    ]),
  ];

  const set = (patch: Partial<ProductFilterValues>) =>
    onChange({ ...value, ...patch });

  return (
    <div className="flex flex-wrap items-center gap-2">
      <Select
        items={categoryItems}
        value={value.category}
        onValueChange={(next) => set({ category: next ?? "all" })}
      >
        <SelectTrigger aria-label={tc("category")} className={TRIGGER_CLASS}>
          <SelectValue placeholder={t("allCategories")} />
        </SelectTrigger>
        <SelectContent>
          {categoryItems.map((item) => (
            <SelectItem key={item.value} value={item.value}>
              {item.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>

      <Select
        items={STATUS_ITEMS}
        value={value.status}
        onValueChange={(next) => set({ status: next ?? "all" })}
      >
        <SelectTrigger aria-label={tc("status")} className={TRIGGER_CLASS}>
          <SelectValue placeholder={tc("allStatuses")} />
        </SelectTrigger>
        <SelectContent>
          {STATUS_ITEMS.map((item) => (
            <SelectItem key={item.value} value={item.value}>
              {item.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>

      <Select
        items={STOCK_ITEMS}
        value={value.stock}
        onValueChange={(next) => set({ stock: next ?? "all" })}
      >
        <SelectTrigger aria-label={tc("stock")} className={TRIGGER_CLASS}>
          <SelectValue placeholder={t("allStock")} />
        </SelectTrigger>
        <SelectContent>
          {STOCK_ITEMS.map((item) => (
            <SelectItem key={item.value} value={item.value}>
              {item.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>

      <Button
        type="button"
        variant={value.onSale ? "default" : "outline"}
        aria-pressed={value.onSale}
        className="h-10"
        onClick={() => set({ onSale: !value.onSale })}
      >
        <Percent className="h-4 w-4 me-2" />
        {t("onSaleOnly")}
      </Button>

      {hasActiveFilters(value) && (
        <Button
          type="button"
          variant="ghost"
          className="h-10 text-muted-foreground"
          onClick={() => onChange(DEFAULT_FILTERS)}
        >
          <X className="h-4 w-4 me-2" />
          {tc("clearFilters")}
        </Button>
      )}
    </div>
  );
}
