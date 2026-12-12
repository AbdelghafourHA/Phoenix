"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";
import { Loader2, Minus, Plus } from "lucide-react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { apiClient, ApiError } from "@/lib/api-client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

interface StockVariant {
  sku: string;
  attributes?: Record<string, string>;
  stock: number;
}

// Must match the backend limit (MAX_STOCK_STEP)
const MAX_STOCK = 1_000_000;

// "Red / M" — or a plain label when the product has no options
const variantLabel = (variant: StockVariant, fallback: string) => {
  const parts = Object.values(variant.attributes ?? {}).filter(Boolean);
  return parts.length > 0 ? parts.join(" / ") : fallback;
};

// What the seller typed -> a valid stock number, or null
const parseStock = (text: string): number | null =>
  /^\d{1,7}$/.test(text.trim()) && Number(text) <= MAX_STOCK
    ? Number(text)
    : null;

interface StockDialogProps {
  productId: string;
  productName: string;
  onClose: () => void;
  // Called after the stock was saved (the page refreshes its list)
  onDone: () => void;
}

// Rendered only while it is needed, so every opening loads the LIVE stock
export default function StockDialog({
  productId,
  productName,
  onClose,
  onDone,
}: StockDialogProps) {
  const t = useTranslations("Dashboard.stock");
  const tc = useTranslations("Dashboard.common");
  // sku -> what the seller typed. A variant that is not here is untouched.
  const [edits, setEdits] = useState<Record<string, string>>({});

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["product-stock", productId],
    queryFn: () => apiClient(`/products/${productId}`),
    // Always the real stock, never a cached copy
    staleTime: 0,
    gcTime: 0,
  });

  const variants: StockVariant[] = data?.data?.product?.variants ?? [];

  // The change for each edited variant = what they typed - the stock they SAW.
  // The server adds this change to the live stock (so an order that arrived
  // meanwhile is kept).
  const changes = variants.flatMap((variant) => {
    const text = edits[variant.sku];
    if (text === undefined) return [];
    const next = parseStock(text);
    return next !== null && next !== variant.stock
      ? [{ sku: variant.sku, delta: next - variant.stock }]
      : [];
  });

  const hasInvalid = variants.some((variant) => {
    const text = edits[variant.sku];
    return text !== undefined && parseStock(text) === null;
  });

  const mutation = useMutation({
    mutationFn: () =>
      apiClient(`/products/${productId}/stock`, {
        method: "PATCH",
        body: JSON.stringify({ adjustments: changes }),
      }),
    onSuccess: () => {
      toast.success(t("updated"));
      onDone();
      onClose();
    },
    onError: (error: Error) => {
      toast.error(error.message || t("updateError"));
      // 409 = the stock changed meanwhile: show the new numbers
      if (error instanceof ApiError && error.status === 409) {
        setEdits({});
        refetch();
      }
    },
  });

  const setValue = (sku: string, value: string) =>
    setEdits((current) => ({ ...current, [sku]: value }));

  const step = (variant: StockVariant, amount: number) => {
    const text = edits[variant.sku];
    const current =
      text === undefined ? variant.stock : parseStock(text) ?? variant.stock;
    setValue(
      variant.sku,
      String(Math.min(MAX_STOCK, Math.max(0, current + amount)))
    );
  };

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !mutation.isPending) onClose();
      }}
    >
      <DialogContent className="sm:max-w-md max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{tc("editStock")}</DialogTitle>
          <DialogDescription className="line-clamp-2">
            {productName}
          </DialogDescription>
        </DialogHeader>

        {isLoading ? (
          <div className="flex justify-center py-10">
            <Loader2 className="h-6 w-6 animate-spin text-primary" />
          </div>
        ) : isError ? (
          <div className="py-6 text-center text-sm text-destructive">
            <p>{t("loadError")}</p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="mt-3"
              onClick={() => refetch()}
            >
              {tc("retry")}
            </Button>
          </div>
        ) : (
          <ul className="space-y-3">
            {variants.map((variant) => {
              const text = edits[variant.sku];
              const invalid = text !== undefined && parseStock(text) === null;

              return (
                <li key={variant.sku} className="space-y-1">
                  <div className="flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium">
                        {variantLabel(variant, tc("product"))}
                      </p>
                      <p className="text-xs text-muted-foreground" dir="ltr">
                        {variant.sku}
                      </p>
                    </div>

                    <div className="flex items-center gap-1" dir="ltr">
                      <Button
                        type="button"
                        variant="outline"
                        size="icon"
                        className="h-9 w-9"
                        aria-label={t("decrease")}
                        disabled={mutation.isPending}
                        onClick={() => step(variant, -1)}
                      >
                        <Minus className="h-4 w-4" />
                      </Button>
                      <Input
                        inputMode="numeric"
                        aria-label={t("stockOf", { name: variantLabel(variant, tc("product")) })}
                        aria-invalid={invalid}
                        className={`h-9 w-20 text-center ${
                          invalid ? "border-destructive" : ""
                        }`}
                        value={text ?? String(variant.stock)}
                        disabled={mutation.isPending}
                        onChange={(e) => setValue(variant.sku, e.target.value)}
                      />
                      <Button
                        type="button"
                        variant="outline"
                        size="icon"
                        className="h-9 w-9"
                        aria-label={t("increase")}
                        disabled={mutation.isPending}
                        onClick={() => step(variant, 1)}
                      >
                        <Plus className="h-4 w-4" />
                      </Button>
                    </div>
                  </div>

                  {invalid && (
                    <p className="text-xs text-destructive" role="alert">
                      {t("integerHint")}
                    </p>
                  )}
                </li>
              );
            })}
          </ul>
        )}

        <DialogFooter className="gap-2 sm:gap-2">
          <Button
            type="button"
            variant="outline"
            disabled={mutation.isPending}
            onClick={onClose}
          >
            {tc("cancel")}
          </Button>
          <Button
            type="button"
            disabled={mutation.isPending || hasInvalid || changes.length === 0}
            onClick={() => mutation.mutate()}
          >
            {mutation.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
            {tc("save")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
