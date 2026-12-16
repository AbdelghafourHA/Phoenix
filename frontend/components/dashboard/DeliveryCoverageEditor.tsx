"use client";

import { useMemo, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  ChevronDown,
  ChevronUp,
  Loader2,
  MapPin,
  Save,
  Search,
  Truck,
} from "lucide-react";

import { ApiError, apiClient } from "@/lib/api-client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";

// ---------------------------------------------------------------------------
// Where does a seller deliver, and how much does it cost?
// Used by the seller himself (/seller/delivery) and by the super admin (a
// dialog on the sellers page). Only the `endpoint` differs.
//
// For every wilaya the platform delivers to, the seller picks:
//   all     = every commune (he can untick some)
//   some    = only the communes he ticks
//   none    = no delivery there
// and, optionally, HIS OWN home price (per wilaya or per commune). With no price
// the platform delivers at the wilaya's price and the fee is shared with the
// other sellers of the order; with a price he delivers himself.
// ---------------------------------------------------------------------------

type Mode = "all" | "some" | "none";

type CommuneDraft = { enabled: boolean; price: string };
type WilayaDraft = {
  mode: Mode;
  price: string;
  communes: Record<number, CommuneDraft>;
};
type Draft = {
  defaultEnabled: boolean;
  officeEnabled: boolean;
  wilayas: Record<number, WilayaDraft>;
};

// What the API stores (see backend/models/SellerDelivery.ts)
type CommuneRule = {
  communeId: number;
  enabled: boolean;
  homePrice?: number | null;
};
type WilayaRule = {
  wilayaCode: number;
  enabled: boolean | null;
  homePrice?: number | null;
  communes: CommuneRule[];
};
type Coverage = {
  configured: boolean;
  defaultEnabled: boolean;
  officeEnabled: boolean;
  coverage: WilayaRule[];
  sellerName?: string;
};

type ActiveWilaya = {
  wilayaCode: number;
  nameFr: string;
  nameAr: string;
  officePrice: number;
  homePrice: number;
};

type Commune = { id: number; nameFr: string; nameAr: string };

const MAX_PRICE = 1_000_000;

// A saved price as the text of its input ("" = no price)
const priceText = (value: number | null | undefined): string =>
  value === null || value === undefined ? "" : String(value);

const emptyWilaya = (): WilayaDraft => ({
  mode: "none",
  price: "",
  communes: {},
});

const isPriceValid = (value: string) =>
  value === "" || (/^\d+$/.test(value) && Number(value) <= MAX_PRICE);

// ---- saved rules -> what the page edits -------------------------------------
const toDraft = (config: Coverage, wilayas: ActiveWilaya[]): Draft => {
  const result: Draft = {
    defaultEnabled: config.defaultEnabled,
    officeEnabled: config.officeEnabled,
    wilayas: {},
  };

  for (const wilaya of wilayas) {
    const rule = config.coverage.find(
      (item) => item.wilayaCode === wilaya.wilayaCode
    );

    const communes: Record<number, CommuneDraft> = {};
    for (const commune of rule?.communes ?? []) {
      communes[commune.communeId] = {
        enabled: commune.enabled,
        price: priceText(commune.homePrice),
      };
    }

    const wilayaEnabled = rule?.enabled ?? config.defaultEnabled;
    const anyCommuneOn = Object.values(communes).some((item) => item.enabled);

    result.wilayas[wilaya.wilayaCode] = {
      mode: wilayaEnabled ? "all" : anyCommuneOn ? "some" : "none",
      price: priceText(rule?.homePrice),
      communes,
    };
  }

  return result;
};

// ---- what the page edits -> what the API wants --------------------------------
// Rules equal to the default are not sent (the body stays small).
const toPayload = (draft: Draft, wilayas: ActiveWilaya[], config: Coverage) => {
  const activeCodes = new Set(wilayas.map((wilaya) => wilaya.wilayaCode));

  // Wilayas the platform switched off keep their saved rules, untouched, so
  // nothing is lost if the platform turns them back on
  const coverage: WilayaRule[] = config.coverage.filter(
    (rule) => !activeCodes.has(rule.wilayaCode)
  );

  for (const wilaya of wilayas) {
    const item = draft.wilayas[wilaya.wilayaCode];
    if (!item) continue;

    const wilayaEnabled = item.mode === "all";
    const communes: CommuneRule[] = [];

    if (item.mode !== "none") {
      for (const [id, commune] of Object.entries(item.communes)) {
        const price =
          commune.enabled && commune.price !== ""
            ? Number(commune.price)
            : null;
        if (commune.enabled !== wilayaEnabled || price !== null) {
          communes.push({
            communeId: Number(id),
            enabled: commune.enabled,
            ...(price !== null ? { homePrice: price } : {}),
          });
        }
      }
      communes.sort((a, b) => a.communeId - b.communeId);
    }

    const price =
      item.mode !== "none" && item.price !== "" ? Number(item.price) : null;

    const enabled =
      wilayaEnabled === draft.defaultEnabled ? null : wilayaEnabled;

    if (enabled === null && price === null && communes.length === 0) continue;

    coverage.push({
      wilayaCode: wilaya.wilayaCode,
      enabled,
      ...(price !== null ? { homePrice: price } : {}),
      communes,
    });
  }

  coverage.sort((a, b) => a.wilayaCode - b.wilayaCode);

  return {
    defaultEnabled: draft.defaultEnabled,
    officeEnabled: draft.officeEnabled,
    coverage,
  };
};

// How many communes does the seller deliver to in this wilaya (null = all)?
const countSelected = (item: WilayaDraft): number | null =>
  item.mode === "some"
    ? Object.values(item.communes).filter((commune) => commune.enabled).length
    : null;

export default function DeliveryCoverageEditor({
  endpoint,
  queryKey,
}: {
  // "/shipping/seller" or "/shipping/admin/sellers/<id>"
  endpoint: string;
  queryKey: readonly unknown[];
}) {
  const t = useTranslations("Dashboard.delivery");
  const tc = useTranslations("Dashboard.common");
  const queryClient = useQueryClient();

  const [search, setSearch] = useState("");
  const [draft, setDraft] = useState<Draft | null>(null);
  // The version of the server data the draft was built from
  const [syncedFrom, setSyncedFrom] = useState<unknown>(null);
  const [savedJson, setSavedJson] = useState("");

  const configQuery = useQuery({
    queryKey,
    queryFn: async () => (await apiClient(endpoint)).data as Coverage,
    staleTime: Infinity,
    gcTime: 0,
    refetchOnWindowFocus: false,
  });

  const wilayasQuery = useQuery({
    queryKey: ["delivery-active-wilayas"],
    queryFn: async () =>
      (await apiClient("/shipping/wilayas")).data.wilayas as ActiveWilaya[],
    staleTime: 0,
    refetchOnWindowFocus: false,
  });

  const config = configQuery.data;
  const wilayas = useMemo(() => wilayasQuery.data ?? [], [wilayasQuery.data]);

  // Build the draft once both answers are here (during render, not in an effect)
  if (config && wilayasQuery.data && syncedFrom !== config) {
    const fresh = toDraft(config, wilayas);
    setSyncedFrom(config);
    setDraft(fresh);
    setSavedJson(JSON.stringify(toPayload(fresh, wilayas, config)));
  }

  const payload = useMemo(
    () => (draft && config ? toPayload(draft, wilayas, config) : null),
    [draft, wilayas, config]
  );
  const hasChanges = !!payload && JSON.stringify(payload) !== savedJson;

  const invalidPrice = useMemo(() => {
    if (!draft) return false;
    return Object.values(draft.wilayas).some(
      (item) =>
        !isPriceValid(item.price) ||
        Object.values(item.communes).some(
          (commune) => !isPriceValid(commune.price)
        )
    );
  }, [draft]);

  const nowhere = useMemo(() => {
    if (!draft || wilayas.length === 0) return false;
    return wilayas.every(
      (wilaya) => (draft.wilayas[wilaya.wilayaCode]?.mode ?? "none") === "none"
    );
  }, [draft, wilayas]);

  const saveMutation = useMutation({
    mutationFn: async () => {
      const body = JSON.stringify(payload);
      await apiClient(endpoint, { method: "PUT", body });
      return body;
    },
    onSuccess: async (submitted) => {
      setSavedJson(submitted);
      toast.success(t("saved"));
      // Re-read what the server really stored, and rebuild the draft from it
      await queryClient.invalidateQueries({ queryKey });
    },
    onError: (error) => {
      toast.error(error instanceof ApiError ? error.message : t("saveError"));
    },
  });

  const updateWilaya = (code: number, patch: Partial<WilayaDraft>) =>
    setDraft((current) =>
      current
        ? {
            ...current,
            wilayas: {
              ...current.wilayas,
              [code]: { ...(current.wilayas[code] ?? emptyWilaya()), ...patch },
            },
          }
        : current
    );

  const setAllWilayas = (mode: Mode) =>
    setDraft((current) => {
      if (!current) return current;
      const next: Record<number, WilayaDraft> = {};
      for (const wilaya of wilayas) {
        const item = current.wilayas[wilaya.wilayaCode] ?? emptyWilaya();
        next[wilaya.wilayaCode] = { ...item, mode };
      }
      return { ...current, wilayas: next };
    });

  // "Everywhere" / "only where I choose". The wilayas that were just following
  // the old default follow the new one; his own choices stay as they are.
  const changeDefault = (value: boolean) =>
    setDraft((current) => {
      if (!current) return current;

      const followedMode: Mode = current.defaultEnabled ? "all" : "none";
      const newMode: Mode = value ? "all" : "none";
      const next: Record<number, WilayaDraft> = {};

      for (const [code, item] of Object.entries(current.wilayas)) {
        next[Number(code)] =
          !hasOwnChoice(item) && item.mode === followedMode
            ? { ...item, mode: newMode }
            : item;
      }

      return { ...current, defaultEnabled: value, wilayas: next };
    });

  if (configQuery.isLoading || wilayasQuery.isLoading) {
    return (
      <div className="flex min-h-64 items-center justify-center gap-3 text-muted-foreground">
        <Loader2 className="h-5 w-5 animate-spin" />
        {t("loading")}
      </div>
    );
  }

  if (configQuery.isError || wilayasQuery.isError || !draft) {
    return (
      <div className="flex min-h-64 flex-col items-center justify-center gap-3 text-center">
        <p className="text-sm text-destructive">{t("loadError")}</p>
        <Button
          variant="outline"
          onClick={() => {
            configQuery.refetch();
            wilayasQuery.refetch();
          }}
        >
          {tc("refresh")}
        </Button>
      </div>
    );
  }

  const term = search.trim().toLowerCase();
  const visibleWilayas = wilayas.filter(
    (wilaya) =>
      !term ||
      wilaya.nameFr.toLowerCase().includes(term) ||
      wilaya.nameAr.includes(search.trim()) ||
      String(wilaya.wilayaCode) === term
  );

  return (
    <div className="space-y-6">
      {/* How the prices work */}
      <div className="rounded-xl border bg-card p-4 text-sm shadow-sm">
        <p className="font-semibold">{t("howTitle")}</p>
        <ul className="mt-2 list-disc space-y-1 ps-5 text-muted-foreground">
          <li>{t("howPlatform")}</li>
          <li>{t("howOwn")}</li>
        </ul>
      </div>

      {/* Where + office */}
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-xl border bg-card p-4 shadow-sm">
          <p className="mb-3 font-semibold">{t("modeTitle")}</p>
          <div className="space-y-2">
            {(
              [
                [true, t("modeAll"), t("modeAllHint")],
                [false, t("modeSelected"), t("modeSelectedHint")],
              ] as const
            ).map(([value, label, hint]) => (
              <label
                key={String(value)}
                className="flex cursor-pointer items-start gap-3 rounded-lg border p-3 has-[:checked]:border-primary has-[:checked]:bg-primary/5"
              >
                <input
                  type="radio"
                  name="delivery-default"
                  className="mt-1"
                  checked={draft.defaultEnabled === value}
                  onChange={() => changeDefault(value)}
                />
                <span>
                  <span className="block text-sm font-medium">{label}</span>
                  <span className="block text-xs text-muted-foreground">
                    {hint}
                  </span>
                </span>
              </label>
            ))}
          </div>
        </div>

        <div className="rounded-xl border bg-card p-4 shadow-sm">
          <p className="mb-3 font-semibold">{t("officeTitle")}</p>
          <label className="flex cursor-pointer items-start gap-3 rounded-lg border p-3 has-[:checked]:border-primary has-[:checked]:bg-primary/5">
            <input
              type="checkbox"
              className="mt-1 h-4 w-4 accent-primary"
              checked={draft.officeEnabled}
              onChange={(event) =>
                setDraft((current) =>
                  current
                    ? { ...current, officeEnabled: event.target.checked }
                    : current
                )
              }
            />
            <span>
              <span className="block text-sm font-medium">
                {t("officeLabel")}
              </span>
              <span className="block text-xs text-muted-foreground">
                {t("officeHint")}
              </span>
            </span>
          </label>
        </div>
      </div>

      {nowhere && (
        <div
          role="alert"
          className="rounded-lg border border-destructive/40 bg-destructive/5 px-4 py-3 text-sm text-destructive"
        >
          {t("nowhere")}
        </div>
      )}

      {hasChanges && (
        <div className="flex items-center gap-2 rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-800 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-300">
          <span className="h-2 w-2 rounded-full bg-amber-500" />
          {t("unsaved")}
        </div>
      )}

      {/* The wilayas */}
      <div className="rounded-xl border bg-card shadow-sm">
        <div className="flex flex-col gap-3 border-b p-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="relative w-full lg:max-w-sm">
            <Search className="absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder={t("searchWilaya")}
              className="ps-9"
            />
          </div>

          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => setAllWilayas("all")}
            >
              {t("allWilayas")}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => setAllWilayas("none")}
            >
              {t("noWilayas")}
            </Button>
          </div>
        </div>

        {wilayas.length === 0 ? (
          <p className="p-6 text-center text-sm text-muted-foreground">
            {t("noActiveWilayas")}
          </p>
        ) : visibleWilayas.length === 0 ? (
          <p className="p-6 text-center text-sm text-muted-foreground">
            {t("noMatches")}
          </p>
        ) : (
          <ul className="divide-y">
            {visibleWilayas.map((wilaya) => (
              <WilayaRow
                key={wilaya.wilayaCode}
                wilaya={wilaya}
                item={draft.wilayas[wilaya.wilayaCode] ?? emptyWilaya()}
                onChange={(patch) => updateWilaya(wilaya.wilayaCode, patch)}
              />
            ))}
          </ul>
        )}
      </div>

      <p className="text-xs text-muted-foreground">{t("footnote")}</p>

      {/* Save */}
      <div className="sticky bottom-4 z-10 flex flex-wrap items-center justify-end gap-3 rounded-xl border bg-card/95 p-3 shadow-lg backdrop-blur">
        {invalidPrice && (
          <p role="alert" className="me-auto text-sm text-destructive">
            {t("invalidPrice")}
          </p>
        )}
        <Button
          type="button"
          variant="outline"
          disabled={!hasChanges || saveMutation.isPending}
          onClick={() => {
            if (!config) return;
            setDraft(toDraft(config, wilayas));
          }}
        >
          {t("discard")}
        </Button>
        <Button
          type="button"
          disabled={
            !hasChanges || invalidPrice || saveMutation.isPending || !payload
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
      </div>
    </div>
  );
}

// Did the seller make a choice for this wilaya (a price or commune rules)?
// A wilaya with no choice simply follows the default.
const hasOwnChoice = (item: WilayaDraft) =>
  item.price !== "" || Object.keys(item.communes).length > 0;

function WilayaRow({
  wilaya,
  item,
  onChange,
}: {
  wilaya: ActiveWilaya;
  item: WilayaDraft;
  onChange: (patch: Partial<WilayaDraft>) => void;
}) {
  const t = useTranslations("Dashboard.delivery");
  const tc = useTranslations("Dashboard.common");
  const locale = useLocale();

  const [open, setOpen] = useState(false);

  const name = locale === "ar" ? wilaya.nameAr : wilaya.nameFr;
  const selected = countSelected(item);

  return (
    <li className="p-4">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
        <div className="flex min-w-0 flex-1 items-center gap-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-muted text-sm font-bold">
            {wilaya.wilayaCode}
          </span>
          <div className="min-w-0">
            <p
              className="truncate font-semibold"
              lang={locale === "ar" ? "ar" : undefined}
              translate="no"
            >
              {name}
            </p>
            <div className="mt-0.5">
              {item.mode === "none" ? (
                <Badge variant="secondary">{t("summaryNone")}</Badge>
              ) : item.mode === "all" ? (
                <Badge className="bg-emerald-100 text-emerald-800 hover:bg-emerald-100">
                  {t("summaryAll")}
                </Badge>
              ) : (
                <Badge className="bg-sky-100 text-sky-800 hover:bg-sky-100">
                  {t("summarySome", { count: selected ?? 0 })}
                </Badge>
              )}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label={t("areaLabel", { name })}
            value={item.mode}
            onChange={(event) => {
              const mode = event.target.value as Mode;
              onChange({ mode });
              if (mode === "some") setOpen(true);
            }}
            className="h-9 rounded-lg border border-input bg-background px-3 text-sm"
          >
            <option value="all">{t("areaAll")}</option>
            <option value="some">{t("areaSome")}</option>
            <option value="none">{t("areaNone")}</option>
          </select>

          {item.mode !== "none" && (
            <>
              <PriceField
                value={item.price}
                placeholder={t("platformPrice", {
                  price: wilaya.homePrice,
                })}
                currency={tc("currencyShort")}
                label={t("wilayaPriceLabel", { name })}
                onChange={(price) => onChange({ price })}
              />

              <Button
                type="button"
                size="sm"
                variant="ghost"
                className="h-9 gap-1 px-2"
                aria-expanded={open}
                onClick={() => setOpen((value) => !value)}
              >
                {t("communes")}
                {open ? (
                  <ChevronUp className="h-4 w-4" />
                ) : (
                  <ChevronDown className="h-4 w-4" />
                )}
              </Button>
            </>
          )}
        </div>
      </div>

      {open && item.mode !== "none" && (
        <CommuneList
          wilayaCode={wilaya.wilayaCode}
          item={item}
          wilayaHomePrice={wilaya.homePrice}
          onChange={onChange}
        />
      )}
    </li>
  );
}

function CommuneList({
  wilayaCode,
  item,
  wilayaHomePrice,
  onChange,
}: {
  wilayaCode: number;
  item: WilayaDraft;
  wilayaHomePrice: number;
  onChange: (patch: Partial<WilayaDraft>) => void;
}) {
  const t = useTranslations("Dashboard.delivery");
  const tc = useTranslations("Dashboard.common");
  const locale = useLocale();
  const [search, setSearch] = useState("");

  const communesQuery = useQuery({
    queryKey: ["delivery-communes", wilayaCode],
    queryFn: async () =>
      (await apiClient(`/shipping/wilayas/${wilayaCode}/communes`)).data
        .communes as Commune[],
    staleTime: 10 * 60 * 1000,
    refetchOnWindowFocus: false,
  });

  // A commune with no rule of his own follows the wilaya choice
  const baseEnabled = item.mode === "all";
  const stateOf = (id: number): CommuneDraft =>
    item.communes[id] ?? { enabled: baseEnabled, price: "" };

  const setCommune = (id: number, patch: Partial<CommuneDraft>) => {
    const next = { ...stateOf(id), ...patch };
    const communes = { ...item.communes };
    // Back to the default and no price: the rule is not needed anymore
    if (next.enabled === baseEnabled && next.price === "") delete communes[id];
    else communes[id] = next;
    onChange({ communes });
  };

  const setAll = (enabled: boolean) => {
    const communes = { ...item.communes };
    for (const commune of communesQuery.data ?? []) {
      const next = { ...stateOf(commune.id), enabled };
      if (next.enabled === baseEnabled && next.price === "") {
        delete communes[commune.id];
      } else {
        communes[commune.id] = next;
      }
    }
    onChange({ communes });
  };

  if (communesQuery.isLoading) {
    return (
      <div className="mt-4 flex items-center gap-2 text-sm text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" />
        {t("loading")}
      </div>
    );
  }

  if (communesQuery.isError || !communesQuery.data) {
    return (
      <div className="mt-4 text-sm text-destructive">
        {t("loadError")}{" "}
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={() => communesQuery.refetch()}
        >
          {tc("refresh")}
        </Button>
      </div>
    );
  }

  const term = search.trim().toLowerCase();
  const communes = communesQuery.data.filter(
    (commune) =>
      !term ||
      commune.nameFr.toLowerCase().includes(term) ||
      commune.nameAr.includes(search.trim())
  );

  return (
    <div className="mt-4 rounded-lg border bg-muted/30 p-3">
      <p className="mb-3 text-xs text-muted-foreground">
        {item.mode === "some" ? t("someHint") : t("allHint")}
      </p>

      <div className="mb-3 flex flex-col gap-2 sm:flex-row sm:items-center">
        <div className="relative w-full sm:max-w-xs">
          <MapPin className="absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder={t("searchCommune")}
            className="h-9 ps-9"
          />
        </div>
        <div className="flex gap-2">
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => setAll(true)}
          >
            {t("selectAll")}
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => setAll(false)}
          >
            {t("clearAll")}
          </Button>
        </div>
      </div>

      {communes.length === 0 ? (
        <p className="py-4 text-center text-sm text-muted-foreground">
          {t("noMatches")}
        </p>
      ) : (
        <ul className="grid gap-2 md:grid-cols-2">
          {communes.map((commune) => {
            const state = stateOf(commune.id);
            const name = locale === "ar" ? commune.nameAr : commune.nameFr;
            return (
              <li
                key={commune.id}
                className="flex items-center gap-3 rounded-lg border bg-card px-3 py-2"
              >
                <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    className="h-4 w-4 shrink-0 accent-primary"
                    checked={state.enabled}
                    onChange={(event) =>
                      setCommune(commune.id, { enabled: event.target.checked })
                    }
                  />
                  <span
                    className="truncate"
                    lang={locale === "ar" ? "ar" : undefined}
                    translate="no"
                  >
                    {name}
                  </span>
                </label>

                {state.enabled && (
                  <PriceField
                    value={state.price}
                    placeholder={String(
                      item.price !== "" ? item.price : wilayaHomePrice
                    )}
                    currency={tc("currencyShort")}
                    label={t("communePriceLabel", { name })}
                    onChange={(price) => setCommune(commune.id, { price })}
                  />
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

function PriceField({
  value,
  placeholder,
  currency,
  label,
  onChange,
}: {
  value: string;
  placeholder: string;
  currency: string;
  label: string;
  onChange: (value: string) => void;
}) {
  const invalid = !isPriceValid(value);
  return (
    <div className="flex items-center gap-1.5">
      <Truck className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
      <Input
        inputMode="numeric"
        aria-label={label}
        aria-invalid={invalid}
        value={value}
        placeholder={placeholder}
        onChange={(event) =>
          onChange(
            event.target.value
              // Arabic-Indic digits (٠-٩) count as the same numbers
              .replace(/[٠-٩]/g, (digit) =>
                String(digit.charCodeAt(0) - 0x0660)
              )
              .replace(/\D/g, "")
              .slice(0, 7)
          )
        }
        className={`h-9 w-28 text-end tabular-nums ${
          invalid ? "border-destructive" : ""
        }`}
      />
      <span className="shrink-0 text-xs text-muted-foreground">{currency}</span>
    </div>
  );
}
