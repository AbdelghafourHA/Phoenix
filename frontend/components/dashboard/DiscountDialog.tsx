"use client";

import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import { Loader2 } from "lucide-react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { apiClient } from "@/lib/api-client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  categoryName,
  restrictCategoryTree,
  type CategoryNode,
} from "@/lib/categories";

type DiscountType = "percentage" | "fixed";
type Scope = "products" | "category" | "all";

interface DiscountPayload {
  type: DiscountType;
  value: number;
  startsAt: string | null;
  endsAt: string | null;
}

// Must match the backend limit
const MAX_PERCENTAGE = 99;

// "2026-12-01T10:00" (local time from the input) -> ISO string, or null if empty
const toIso = (value: string) => (value ? new Date(value).toISOString() : null);

// A Date -> "2026-12-01T10:00" in local time (the format datetime-local uses)
const toLocalInput = (date: Date) =>
  new Date(date.getTime() - date.getTimezoneOffset() * 60_000)
    .toISOString()
    .slice(0, 16);

interface DiscountDialogProps {
  // The products currently selected (can be empty)
  productIds: string[];
  // true = the discount is for exactly these products (row action)
  lockScope?: boolean;
  onClose: () => void;
  // Called after the discount was applied or removed
  onDone?: () => void;
}

// Rendered only while it is needed, so every opening starts with a clean form
export default function DiscountDialog({
  productIds,
  lockScope = false,
  onClose,
  onDone,
}: DiscountDialogProps) {
  const t = useTranslations("Dashboard.discount");
  const tc = useTranslations("Dashboard.common");
  const locale = useLocale();
  const queryClient = useQueryClient();

  const [scope, setScope] = useState<Scope>(
    lockScope || productIds.length > 0 ? "products" : "all"
  );
  const [categoryId, setCategoryId] = useState("");
  const [type, setType] = useState<DiscountType>("percentage");
  const [value, setValue] = useState("");
  const [startsAt, setStartsAt] = useState("");
  const [endsAt, setEndsAt] = useState("");

  // Categories are only needed for the "category" scope
  const { data: categoriesData } = useQuery({
    queryKey: ["categories"],
    queryFn: () => apiClient("/categories"),
    staleTime: 5 * 60 * 1000,
    enabled: scope === "category",
  });
  // Only the categories this seller has products in
  const { data: myCategoriesData } = useQuery({
    queryKey: ["seller-category-ids"],
    queryFn: () => apiClient("/products/my-categories"),
    staleTime: 60 * 1000,
    enabled: scope === "category",
  });

  const tree: CategoryNode[] = restrictCategoryTree(
    categoriesData?.data?.categories ?? [],
    myCategoriesData?.data?.categoryIds ?? []
  );

  // The earliest date the inputs offer (computed once, when the dialog opens)
  const [minDate] = useState(() => toLocalInput(new Date()));

  const mutation = useMutation({
    mutationFn: (discount: DiscountPayload | null) => {
      const target =
        scope === "products"
          ? { productIds }
          : scope === "category"
          ? { categoryId }
          : { all: true };

      return apiClient("/products/discounts", {
        method: "PATCH",
        body: JSON.stringify({ ...target, discount }),
      });
    },
    onSuccess: (response, discount) => {
      queryClient.invalidateQueries({ queryKey: ["seller-products"] });
      queryClient.invalidateQueries({ queryKey: ["admin-products"] });
      queryClient.invalidateQueries({ queryKey: ["store-products"] });
      queryClient.invalidateQueries({ queryKey: ["product"] });

      const count = response?.data?.affectedCount ?? 0;
      toast.success(
        discount
          ? t("applied", { count })
          : t("removed", { count })
      );
      onDone?.();
      onClose();
    },
    onError: (error: any) => {
      toast.error(error.message || t("applyError"));
    },
  });

  // Returns an error message, or null when the target is fine
  const checkTarget = (): string | null => {
    if (scope === "products" && productIds.length === 0) {
      return t("selectOne");
    }
    if (scope === "category" && !categoryId) {
      return tc("chooseCategory");
    }
    return null;
  };

  // Returns an error message, or null when the discount values are fine
  const checkDiscount = (): string | null => {
    const number = Number(value);
    if (!value || !Number.isFinite(number) || number <= 0) {
      return t("valueRequired");
    }
    if (type === "percentage" && number > MAX_PERCENTAGE) {
      return t("percentMax", { max: MAX_PERCENTAGE });
    }
    if (endsAt && new Date(endsAt).getTime() <= Date.now()) {
      return t("endFuture");
    }
    if (startsAt && endsAt && new Date(endsAt) <= new Date(startsAt)) {
      return t("endAfterStart");
    }
    return null;
  };

  const handleApply = () => {
    const problem = checkTarget() ?? checkDiscount();
    if (problem) {
      toast.error(problem);
      return;
    }
    mutation.mutate({
      type,
      value: Number(value),
      startsAt: toIso(startsAt),
      endsAt: toIso(endsAt),
    });
  };

  const handleRemove = () => {
    const problem = checkTarget();
    if (problem) {
      toast.error(problem);
      return;
    }
    mutation.mutate(null);
  };

  const description =
    scope === "products"
      ? t("scopeSelected", { count: productIds.length })
      : scope === "category"
      ? t("scopeCategory")
      : t("scopeAll");

  const scopeButtons: { id: Scope; label: string; disabled?: boolean }[] = [
    {
      id: "products",
      label: t("selectedCount", { count: productIds.length }),
      disabled: productIds.length === 0,
    },
    { id: "category", label: t("categoryScope") },
    { id: "all", label: t("allMine") },
  ];

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !mutation.isPending) onClose();
      }}
    >
      <DialogContent className="sm:max-w-md max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{tc("applyDiscount")}</DialogTitle>
          <DialogDescription>
            {t("replaceNote", { description })}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          {/* Target */}
          {!lockScope && (
            <div className="space-y-2">
              <Label>{t("applyTo")}</Label>
              <div className="grid grid-cols-3 gap-2">
                {scopeButtons.map((button) => (
                  <Button
                    key={button.id}
                    type="button"
                    size="sm"
                    aria-pressed={scope === button.id}
                    disabled={button.disabled}
                    variant={scope === button.id ? "default" : "outline"}
                    onClick={() => setScope(button.id)}
                  >
                    {button.label}
                  </Button>
                ))}
              </div>

              {scope === "category" && (
                <select
                  aria-label={tc("category")}
                  value={categoryId}
                  onChange={(e) => setCategoryId(e.target.value)}
                  className="h-9 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
                >
                  <option value="">
                    {tree.length === 0
                      ? t("noCategoryProducts")
                      : tc("chooseCategory")}
                  </option>
                  {tree.map((main) => (
                    <optgroup key={main._id} label={categoryName(main, locale)}>
                      <option value={main._id}>{t("allInCategory", { name: categoryName(main, locale) })}</option>
                      {(main.children ?? []).map((sub) => (
                        <option key={sub._id} value={sub._id}>
                          {categoryName(sub, locale)}
                        </option>
                      ))}
                    </optgroup>
                  ))}
                </select>
              )}
            </div>
          )}

          {/* Type */}
          <div className="space-y-2">
            <Label>{t("discountType")}</Label>
            <div className="grid grid-cols-2 gap-2">
              <Button
                type="button"
                aria-pressed={type === "percentage"}
                variant={type === "percentage" ? "default" : "outline"}
                onClick={() => setType("percentage")}
              >
                {t("percentage")}
              </Button>
              <Button
                type="button"
                aria-pressed={type === "fixed"}
                variant={type === "fixed" ? "default" : "outline"}
                onClick={() => setType("fixed")}
              >
                {t("fixedAmount")}
              </Button>
            </div>
          </div>

          {/* Value */}
          <div className="space-y-2">
            <Label htmlFor="discount-value">
              {type === "percentage"
                ? t("percentLabel", { max: MAX_PERCENTAGE })
                : t("amountLabel")}
            </Label>
            <Input
              id="discount-value"
              type="number"
              inputMode="decimal"
              min={0}
              step="any"
              placeholder={type === "percentage" ? "20" : "500"}
              value={value}
              onChange={(e) => setValue(e.target.value)}
            />
            {type === "fixed" && (
              <p className="text-xs text-muted-foreground">
                {t("fixedHint")}
              </p>
            )}
          </div>

          {/* Dates (optional) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label htmlFor="discount-starts">{t("startsAt")}</Label>
              <Input
                id="discount-starts"
                type="datetime-local"
                dir="ltr"
                value={startsAt}
                min={minDate}
                onChange={(e) => setStartsAt(e.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="discount-ends">{t("endsAt")}</Label>
              <Input
                id="discount-ends"
                type="datetime-local"
                dir="ltr"
                value={endsAt}
                min={startsAt || minDate}
                onChange={(e) => setEndsAt(e.target.value)}
              />
            </div>
          </div>
          <p className="text-xs text-muted-foreground">
            {t("noDatesHint")}
          </p>
        </div>

        <DialogFooter className="gap-2 sm:gap-2">
          <Button
            type="button"
            variant="outline"
            className="text-destructive"
            disabled={mutation.isPending}
            onClick={handleRemove}
          >
            {t("removeDiscount")}
          </Button>
          <Button
            type="button"
            disabled={mutation.isPending}
            onClick={handleApply}
          >
            {mutation.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
            {t("apply")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
