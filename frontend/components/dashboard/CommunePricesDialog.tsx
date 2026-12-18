"use client";

import { useMemo, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Loader2, Save, Search } from "lucide-react";

import { ApiError, apiClient } from "@/lib/api-client";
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

// ---------------------------------------------------------------------------
// The home prices the super admin gives to SOME communes of one wilaya.
// A commune left empty uses the wilaya's home price (and follows it when the
// wilaya's price changes). Only the super admin can open this: sellers never
// set a price.
// ---------------------------------------------------------------------------

type CommunePrice = {
  id: number;
  nameFr: string;
  nameAr: string;
  // null = uses the wilaya's home price
  homePrice: number | null;
};

type Data = { wilayaHomePrice: number; communes: CommunePrice[] };

const MAX_PRICE = 1_000_000;

const isPriceValid = (value: string) =>
  value === "" || (/^\d+$/.test(value) && Number(value) <= MAX_PRICE);

export default function CommunePricesDialog({
  wilaya,
  defaultPrice,
  onClose,
}: {
  wilaya: { wilayaCode: number; nameFr: string; nameAr: string };
  // The wilaya's home price as the admin sees it now (even if not saved yet)
  defaultPrice: number;
  onClose: () => void;
}) {
  const t = useTranslations("Dashboard.wilayas");
  const tc = useTranslations("Dashboard.common");
  const locale = useLocale();
  const queryClient = useQueryClient();

  const [search, setSearch] = useState("");
  // The text of each commune's price input ("" = the wilaya's price)
  const [draft, setDraft] = useState<Record<number, string> | null>(null);
  const [syncedFrom, setSyncedFrom] = useState<Data | null>(null);

  const query = useQuery({
    queryKey: ["admin-commune-prices", wilaya.wilayaCode],
    queryFn: async () =>
      (await apiClient(`/shipping/admin/wilayas/${wilaya.wilayaCode}/communes`))
        .data as Data,
    staleTime: 0,
    gcTime: 0,
    refetchOnWindowFocus: false,
  });

  const data = query.data;

  // Build the draft once the answer is here (during render, not in an effect)
  if (data && syncedFrom !== data) {
    const fresh: Record<number, string> = {};
    for (const commune of data.communes) {
      if (commune.homePrice !== null) fresh[commune.id] = String(commune.homePrice);
    }
    setSyncedFrom(data);
    setDraft(fresh);
  }

  const savedPrices = useMemo(() => {
    const saved: Record<number, string> = {};
    for (const commune of data?.communes ?? []) {
      if (commune.homePrice !== null) saved[commune.id] = String(commune.homePrice);
    }
    return saved;
  }, [data]);

  // What the API wants: only the communes that have a price
  const payload = useMemo(
    () =>
      Object.entries(draft ?? {})
        .filter(([, value]) => value !== "")
        .map(([id, value]) => ({ communeId: Number(id), homePrice: Number(value) }))
        .sort((a, b) => a.communeId - b.communeId),
    [draft]
  );

  const hasChanges =
    JSON.stringify(payload) !==
    JSON.stringify(
      Object.entries(savedPrices)
        .map(([id, value]) => ({ communeId: Number(id), homePrice: Number(value) }))
        .sort((a, b) => a.communeId - b.communeId)
    );

  const invalid = Object.values(draft ?? {}).some((value) => !isPriceValid(value));

  const saveMutation = useMutation({
    mutationFn: () =>
      apiClient(`/shipping/admin/wilayas/${wilaya.wilayaCode}/communes`, {
        method: "PUT",
        body: JSON.stringify({ prices: payload }),
      }),
    onSuccess: async () => {
      toast.success(t("communePricesSaved"));
      await queryClient.invalidateQueries({
        queryKey: ["admin-shipping-wilayas"],
      });
      onClose();
    },
    onError: (error) => {
      toast.error(
        error instanceof ApiError ? error.message : t("communePricesSaveError")
      );
    },
  });

  const setPrice = (id: number, value: string) =>
    setDraft((current) => {
      const next = { ...(current ?? {}) };
      if (value === "") delete next[id];
      else next[id] = value;
      return next;
    });

  const term = search.trim().toLowerCase();
  const communes = (data?.communes ?? []).filter(
    (commune) =>
      !term ||
      commune.nameFr.toLowerCase().includes(term) ||
      commune.nameAr.includes(search.trim())
  );

  const wilayaName = locale === "ar" ? wilaya.nameAr : wilaya.nameFr;

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !saveMutation.isPending) onClose();
      }}
    >
      <DialogContent className="flex max-h-[88vh] flex-col sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{t("communePricesTitle", { name: wilayaName })}</DialogTitle>
          <DialogDescription>
            {t("communePricesDescription", {
              price: `${defaultPrice} ${tc("currencyShort")}`,
            })}
          </DialogDescription>
        </DialogHeader>

        {query.isLoading ? (
          <div className="flex min-h-48 items-center justify-center gap-3 text-muted-foreground">
            <Loader2 className="h-5 w-5 animate-spin" />
            {t("communePricesLoading")}
          </div>
        ) : query.isError || !data || !draft ? (
          <div className="flex min-h-48 flex-col items-center justify-center gap-3 text-center">
            <p className="text-sm text-destructive">
              {t("communePricesLoadError")}
            </p>
            <Button variant="outline" onClick={() => query.refetch()}>
              {tc("refresh")}
            </Button>
          </div>
        ) : (
          <>
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
              <div className="relative w-full sm:max-w-xs">
                <Search className="absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder={t("searchCommune")}
                  className="h-9 ps-9"
                />
              </div>
              <p className="text-xs text-muted-foreground sm:ms-auto">
                {t("customCount", { count: payload.length })}
              </p>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={payload.length === 0 && Object.keys(draft).length === 0}
                onClick={() => setDraft({})}
              >
                {t("resetAll")}
              </Button>
            </div>

            <div className="-mx-1 min-h-0 flex-1 overflow-y-auto px-1">
              {communes.length === 0 ? (
                <p className="py-8 text-center text-sm text-muted-foreground">
                  {t("noCommuneMatches")}
                </p>
              ) : (
                <ul className="grid gap-2 md:grid-cols-2">
                  {communes.map((commune) => {
                    const value = draft[commune.id] ?? "";
                    const name =
                      locale === "ar" ? commune.nameAr : commune.nameFr;
                    const bad = !isPriceValid(value);

                    return (
                      <li
                        key={commune.id}
                        className={`flex items-center gap-3 rounded-lg border px-3 py-2 ${
                          value !== "" ? "border-primary/40 bg-primary/5" : ""
                        }`}
                      >
                        <span
                          className="min-w-0 flex-1 truncate text-sm"
                          lang={locale === "ar" ? "ar" : undefined}
                          translate="no"
                        >
                          {name}
                        </span>
                        <div className="flex shrink-0 items-center gap-1.5">
                          <Input
                            inputMode="numeric"
                            aria-label={t("communePriceLabel", { name })}
                            aria-invalid={bad}
                            value={value}
                            placeholder={String(defaultPrice)}
                            onChange={(event) =>
                              setPrice(
                                commune.id,
                                event.target.value
                                  // Arabic-Indic digits count as the same numbers
                                  .replace(/[٠-٩]/g, (digit) =>
                                    String(digit.charCodeAt(0) - 0x0660)
                                  )
                                  .replace(/\D/g, "")
                                  .slice(0, 7)
                              )
                            }
                            className={`h-9 w-24 text-end tabular-nums ${
                              bad ? "border-destructive" : ""
                            }`}
                          />
                          <span className="text-xs text-muted-foreground">
                            {tc("currencyShort")}
                          </span>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>

            {invalid && (
              <p role="alert" className="text-sm text-destructive">
                {t("priceInvalid")}
              </p>
            )}
          </>
        )}

        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            disabled={saveMutation.isPending}
            onClick={onClose}
          >
            {tc("cancel")}
          </Button>
          <Button
            type="button"
            disabled={
              !data || !hasChanges || invalid || saveMutation.isPending
            }
            onClick={() => saveMutation.mutate()}
          >
            {saveMutation.isPending ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Save className="h-4 w-4" />
            )}
            {saveMutation.isPending ? tc("saving") : tc("saveChanges")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
