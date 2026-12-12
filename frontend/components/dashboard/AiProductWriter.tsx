"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";
import type { UseFormReturn } from "react-hook-form";
import { useMutation, useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { Loader2, RefreshCw, Sparkles } from "lucide-react";
import { ApiError, apiClient } from "@/lib/api-client";
import type { ProductValues } from "@/lib/validations/product";
import type { CategoryNode } from "@/lib/categories";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

interface AiResult {
  name: string;
  description: { ar: string; fr: string; en: string };
  category?: {
    categoryId: string;
    subCategoryId: string | null;
    label: string;
  } | null;
}
type FieldKey = "name" | "ar" | "fr" | "en";

const FIELDS: { key: FieldKey; dir: "rtl" | "ltr" | "auto" }[] = [
  { key: "name", dir: "auto" },
  { key: "ar", dir: "rtl" },
  { key: "fr", dir: "ltr" },
  { key: "en", dir: "ltr" },
];

const ALL_SELECTED: Record<FieldKey, boolean> = {
  name: true,
  ar: true,
  fr: true,
  en: true,
};

const errorMessage = (
  error: unknown,
  t: (key: "errBusy" | "errContent" | "errTimeout" | "errUnavailable" | "errNetwork") => string
): string => {
  if (error instanceof ApiError) {
    if (error.status === 429) return t("errBusy");
    if (error.status === 422) return t("errContent");
    if (error.status === 504) return t("errTimeout");
    if (error.status >= 500) return t("errUnavailable");
    return error.message;
  }
  return t("errNetwork");
};

// What the form already knows about the product (the more, the better the result)
const buildRequest = (
  form: UseFormReturn<ProductValues>,
  categoryTree: CategoryNode[],
  notes: string
) => {
  const values = form.getValues();
  const main = categoryTree.find((c) => c._id === values.category);
  const sub = main?.children?.find((c) => c._id === values.subCategory);
  const options = (values.options ?? [])
    .filter((o) => o.name.trim() && o.values.length > 0)
    .map((o) => `${o.name.trim()}: ${o.values.join(", ")}`.slice(0, 120))
    .slice(0, 10);

  return {
    name: values.name.trim().slice(0, 150),
    description: values.description.ar.trim().slice(0, 3000) || undefined,
    category: main?.name.ar,
    subCategory: sub?.name.ar,
    brand: values.brand.trim() || undefined,
    audience: values.audience ?? undefined,
    options: options.length > 0 ? options : undefined,
    notes: notes.trim() || undefined,
  };
};

export default function AiProductWriter({
  form,
  categoryTree,
}: {
  form: UseFormReturn<ProductValues>;
  categoryTree: CategoryNode[];
}) {
  const t = useTranslations("Dashboard.aiWriter");
  const tc = useTranslations("Dashboard.common");
  const fieldLabels: Record<FieldKey, string> = {
    name: tc("productName"),
    ar: t("descName"),
    fr: t("descFr"),
    en: t("descEn"),
  };
  const [open, setOpen] = useState(false);
  const [notes, setNotes] = useState("");
  const [result, setResult] = useState<AiResult | null>(null);
  const [selected, setSelected] = useState(ALL_SELECTED);
  const [useCategory, setUseCategory] = useState(true);

  // Hidden when the server has no AI key (or when the user is not a seller)
  const { data: status } = useQuery({
    queryKey: ["ai-status"],
    queryFn: () => apiClient("/ai/status"),
    staleTime: 10 * 60 * 1000,
    retry: false,
  });

  const mutation = useMutation({
    mutationFn: () =>
      apiClient("/ai/product-text", {
        method: "POST",
        body: JSON.stringify(buildRequest(form, categoryTree, notes)),
      }),
    onSuccess: (res) => {
      setResult(res.data as AiResult);
      setSelected(ALL_SELECTED);
      setUseCategory(true);
    },
  });

  if (status?.data?.enabled !== true) return null;

  const handleOpen = () => {
    if (form.getValues("name").trim().length < 3) {
      toast.error(t("needName"));
      form.setFocus("name");
      return;
    }
    setResult(null);
    mutation.reset();
    setOpen(true);
    mutation.mutate();
  };

  const handleApply = () => {
    if (!result) return;
    const options = { shouldDirty: true, shouldValidate: true } as const;
    if (selected.name) form.setValue("name", result.name, options);
    if (selected.ar)
      form.setValue("description.ar", result.description.ar, options);
    if (selected.fr)
      form.setValue("description.fr", result.description.fr, options);
    if (selected.en)
      form.setValue("description.en", result.description.en, options);
    toast.success(t("applied"));
    setOpen(false);
    if (useCategory && result.category) {
      form.setValue("category", result.category.categoryId, options);
      form.setValue("subCategory", result.category.subCategoryId, options);
    }
  };

  const current = form.getValues();
  const selectedCount =
    (useCategory && result?.category ? 1 : 0) +
    FIELDS.filter(
      ({ key }) =>
        selected[key] &&
        (key === "name" ? result?.name : result?.description[key])
    ).length;

  return (
    <>
      <div className="flex flex-col gap-3 rounded-xl border border-primary/20 bg-primary/5 p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1">
          <p className="flex items-center gap-2 text-sm font-semibold">
            <Sparkles className="h-4 w-4 text-primary" aria-hidden="true" />
            {t("title")}
          </p>
          <p className="text-xs text-muted-foreground">
            {t("intro")}
          </p>
        </div>
        <Button
          type="button"
          onClick={handleOpen}
          className="shrink-0 gap-2 rounded-full"
        >
          <Sparkles className="h-4 w-4" aria-hidden="true" />
          {t("writeForMe")}
        </Button>
      </div>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>{t("suggestionsTitle")}</DialogTitle>
            <DialogDescription>
              {t("suggestionsHint")}
            </DialogDescription>
          </DialogHeader>

          <div aria-live="polite" className="space-y-4">
            {mutation.isPending && (
              <div className="flex items-center justify-center gap-3 py-12 text-muted-foreground">
                <Loader2 className="h-5 w-5 animate-spin text-primary" />
                {t("writing")}
              </div>
            )}

            {mutation.isError && (
              <p className="rounded-lg border border-destructive/30 bg-destructive/5 p-4 text-sm text-destructive">
                {errorMessage(mutation.error, t)}
              </p>
            )}

            {result?.category && !mutation.isPending && (
              <label className="block cursor-pointer space-y-2 rounded-lg border border-border p-3 has-[:checked]:border-primary/50 has-[:checked]:bg-primary/5">
                <span className="flex items-center gap-2 text-sm font-medium">
                  <input
                    type="checkbox"
                    checked={useCategory}
                    onChange={(e) => setUseCategory(e.target.checked)}
                    className="h-4 w-4 accent-primary"
                  />
                  {t("suggestedCategory")}
                </span>
                <p className="text-sm text-foreground">
                  {result.category.label}
                </p>
              </label>
            )}

            {result &&
              !mutation.isPending &&
              FIELDS.map(({ key, dir }) => {
                const suggested =
                  key === "name" ? result.name : result.description[key];
                if (!suggested) return null;
                const existing = (
                  key === "name" ? current.name : current.description[key]
                ).trim();
                const replaces = existing !== "" && existing !== suggested;

                return (
                  <label
                    key={key}
                    className="block cursor-pointer space-y-2 rounded-lg border border-border p-3 has-[:checked]:border-primary/50 has-[:checked]:bg-primary/5"
                  >
                    <span className="flex items-center gap-2 text-sm font-medium">
                      <input
                        type="checkbox"
                        checked={selected[key]}
                        onChange={(e) =>
                          setSelected((s) => ({
                            ...s,
                            [key]: e.target.checked,
                          }))
                        }
                        className="h-4 w-4 accent-primary"
                      />
                      {fieldLabels[key]}
                      {replaces && (
                        <span className="text-xs font-normal text-amber-600">
                          {t("willReplace")}
                        </span>
                      )}
                    </span>
                    <p
                      dir={dir}
                      className="whitespace-pre-line text-sm leading-relaxed text-foreground"
                    >
                      {suggested}
                    </p>
                  </label>
                );
              })}

            {!mutation.isPending && (
              <div className="space-y-2">
                <label
                  htmlFor="ai-notes"
                  className="text-sm font-medium leading-none"
                >
                  {t("extraDetails")}
                </label>
                <Textarea
                  id="ai-notes"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  maxLength={500}
                  placeholder={t("extraPlaceholder")}
                  className="min-h-[72px]"
                />
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => mutation.mutate()}
                  className="gap-2 rounded-full"
                >
                  <RefreshCw className="h-4 w-4" aria-hidden="true" />
                  {result ? t("rewrite") : t("tryAgain")}
                </Button>
              </div>
            )}
          </div>

          <DialogFooter className="gap-2 sm:justify-start">
            <Button
              type="button"
              onClick={handleApply}
              disabled={!result || mutation.isPending || selectedCount === 0}
              className="rounded-full"
            >
              {t("applySelected", { count: selectedCount })}
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => setOpen(false)}
              className="rounded-full"
            >
              {tc("close")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
