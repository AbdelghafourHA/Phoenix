"use client";

import { useTranslations } from "next-intl";
import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  Search,
  MapPin,
  Save,
  Loader2,
  RefreshCw,
  Truck,
  Building2,
  CheckCircle2,
  XCircle,
  Coins,
} from "lucide-react";

import { apiClient } from "@/lib/api-client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import ConfirmDialog from "@/components/shared/ConfirmDialog";
import CommunePricesDialog from "@/components/dashboard/CommunePricesDialog";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

interface Wilaya {
  wilayaCode: number;
  nameAr: string;
  nameFr: string;
  communesCount: number;
  // How many communes have a home price of their own
  customCommunes: number;
  officePrice: number;
  homePrice: number;
  isActive: boolean;
}

type Filter = "all" | "active" | "inactive";

export default function AdminWilayasPage() {
  const t = useTranslations("Dashboard.wilayas");
  const tc = useTranslations("Dashboard.common");
  const queryClient = useQueryClient();

  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [drafts, setDrafts] = useState<Record<number, Wilaya>>({});
  const [confirmRefreshOpen, setConfirmRefreshOpen] = useState(false);
  // The wilaya whose commune prices are being edited (null = dialog closed)
  const [pricesFor, setPricesFor] = useState<number | null>(null);

  const { data, isLoading, isError, isFetching, refetch } = useQuery({
    queryKey: ["admin-shipping-wilayas"],
    queryFn: () => apiClient("/shipping/admin/wilayas"),
    staleTime: 0,
  });

  const originalRows: Wilaya[] = data?.data?.wilayas ?? [];

  const rows = useMemo(
    () => originalRows.map((row) => drafts[row.wilayaCode] ?? row),
    [originalRows, drafts]
  );

  const hasChanges = Object.keys(drafts).length > 0;

  const activeCount = rows.filter((row) => row.isActive).length;
  const inactiveCount = rows.length - activeCount;

  const filteredRows = useMemo(() => {
    const term = search.trim().toLocaleLowerCase();

    return rows.filter((row) => {
      const matchesSearch =
        !term ||
        String(row.wilayaCode).includes(term) ||
        row.nameAr.toLocaleLowerCase().includes(term) ||
        row.nameFr.toLocaleLowerCase().includes(term);

      const matchesFilter =
        filter === "all" ||
        (filter === "active" && row.isActive) ||
        (filter === "inactive" && !row.isActive);

      return matchesSearch && matchesFilter;
    });
  }, [rows, search, filter]);

  const saveMutation = useMutation({
    mutationFn: (wilayas: Wilaya[]) =>
      apiClient("/shipping/admin/wilayas", {
        method: "PUT",
        body: JSON.stringify({
          wilayas: wilayas.map((row) => ({
            wilayaCode: row.wilayaCode,
            officePrice: row.officePrice,
            homePrice: row.homePrice,
            isActive: row.isActive,
          })),
        }),
      }),
    onSuccess: async () => {
      setDrafts({});
      await queryClient.invalidateQueries({
        queryKey: ["admin-shipping-wilayas"],
      });
      await queryClient.invalidateQueries({
        queryKey: ["shipping-wilayas"],
      });
      toast.success(t("saved"));
    },
    onError: (error: Error) => {
      toast.error(error.message || t("saveError"));
    },
  });

  const updateDraft = (row: Wilaya, changes: Partial<Wilaya>) => {
    const original = originalRows.find(
      (item) => item.wilayaCode === row.wilayaCode
    );

    if (!original) return;

    const updated = { ...row, ...changes };

    const isUnchanged =
      updated.officePrice === original.officePrice &&
      updated.homePrice === original.homePrice &&
      updated.isActive === original.isActive;

    setDrafts((current) => {
      const next = { ...current };

      if (isUnchanged) {
        delete next[row.wilayaCode];
      } else {
        next[row.wilayaCode] = updated;
      }

      return next;
    });
  };

  const handlePriceChange = (
    row: Wilaya,
    field: "officePrice" | "homePrice",
    value: string
  ) => {
    if (!/^\d*$/.test(value)) return;

    updateDraft(row, {
      [field]: value === "" ? 0 : Number(value),
    });
  };

  const handleSave = () => {
    if (!hasChanges || saveMutation.isPending) return;

    const invalid = Object.values(drafts).some(
      (row) =>
        !Number.isInteger(row.officePrice) ||
        !Number.isInteger(row.homePrice) ||
        row.officePrice < 0 ||
        row.homePrice < 0 ||
        row.officePrice > 1_000_000 ||
        row.homePrice > 1_000_000
    );

    if (invalid) {
      toast.error(t("priceInvalid"));
      return;
    }

    saveMutation.mutate(Object.values(drafts));
  };

  const pricesRow = rows.find((row) => row.wilayaCode === pricesFor);

  const handleRefresh = async () => {
    if (hasChanges) {
      setConfirmRefreshOpen(true);
      return;
    }

    await refetch();
  };

  const discardAndRefresh = async () => {
    setConfirmRefreshOpen(false);
    setDrafts({});
    await refetch();
    toast.info(t("discarded"));
  };

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <ConfirmDialog
        open={confirmRefreshOpen}
        onOpenChange={setConfirmRefreshOpen}
        title={t("discardTitle")}
        description={t("discardDescription")}
        confirmText={t("discardConfirm")}
        cancelText={tc("cancel")}
        onConfirm={discardAndRefresh}
      />

      {pricesRow && (
        <CommunePricesDialog
          // A new dialog (and a new draft) for every wilaya
          key={pricesRow.wilayaCode}
          wilaya={pricesRow}
          defaultPrice={pricesRow.homePrice}
          onClose={() => setPricesFor(null)}
        />
      )}

      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">{t("title")}</h1>
          <p className="mt-1 text-sm text-muted-foreground">{t("subtitle")}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={handleRefresh}
            disabled={isFetching || saveMutation.isPending}
          >
            <RefreshCw
              className={`h-4 w-4 ${isFetching ? "animate-spin" : ""}`}
            />
            {tc("refresh")}
          </Button>

          <Button
            type="button"
            onClick={handleSave}
            disabled={!hasChanges || saveMutation.isPending}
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

      {hasChanges && (
        <div className="flex items-center gap-2 rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-800 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-300">
          <span className="h-2 w-2 rounded-full bg-amber-500" />
          {t("unsaved", { count: Object.keys(drafts).length })}
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard
          icon={<MapPin className="h-5 w-5" />}
          label={t("filterAll")}
          value={rows.length}
        />
        <StatCard
          icon={<CheckCircle2 className="h-5 w-5 text-emerald-600" />}
          label={t("filterActive")}
          value={activeCount}
        />
        <StatCard
          icon={<XCircle className="h-5 w-5 text-muted-foreground" />}
          label={t("filterInactive")}
          value={inactiveCount}
        />
      </div>

      <div className="rounded-xl border bg-card shadow-sm">
        <div className="flex flex-col gap-3 border-b p-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="relative w-full lg:max-w-sm">
            <Search className="absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder={t("searchPlaceholder")}
              className="ps-9"
            />
          </div>

          <div className="flex flex-wrap gap-2">
            {(
              [
                ["all", t("filterAll")],
                ["active", t("filterActive")],
                ["inactive", t("filterInactive")],
              ] as const
            ).map(([value, label]) => (
              <Button
                key={value}
                type="button"
                size="sm"
                variant={filter === value ? "default" : "outline"}
                onClick={() => setFilter(value)}
              >
                {label}
              </Button>
            ))}
          </div>
        </div>

        {isLoading ? (
          <div className="flex min-h-64 items-center justify-center gap-3 text-muted-foreground">
            <Loader2 className="h-5 w-5 animate-spin" />
            {t("loading")}
          </div>
        ) : isError ? (
          <div className="flex min-h-64 flex-col items-center justify-center gap-3 text-center">
            <p className="text-sm text-destructive">{t("loadError")}</p>
            <Button variant="outline" onClick={() => refetch()}>
              {tc("refresh")}
            </Button>
          </div>
        ) : filteredRows.length === 0 ? (
          <div className="flex min-h-48 items-center justify-center text-sm text-muted-foreground">
            {t("noMatches")}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t("wilaya")}</TableHead>
                  <TableHead>{t("communes")}</TableHead>
                  <TableHead>
                    <span className="inline-flex items-center gap-2">
                      <Building2 className="h-4 w-4" />
                      {t("officeDelivery")}
                    </span>
                  </TableHead>
                  <TableHead>
                    <span className="inline-flex items-center gap-2">
                      <Truck className="h-4 w-4" />
                      {t("homeDelivery")}
                    </span>
                  </TableHead>
                  <TableHead>{tc("status")}</TableHead>
                </TableRow>
              </TableHeader>

              <TableBody>
                {filteredRows.map((row) => {
                  const changed = Boolean(drafts[row.wilayaCode]);

                  return (
                    <TableRow
                      key={row.wilayaCode}
                      className={
                        changed ? "bg-amber-50/50 dark:bg-amber-950/10" : ""
                      }
                    >
                      <TableCell>
                        <div className="flex items-center gap-3">
                          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-muted text-sm font-bold">
                            {row.wilayaCode}
                          </span>
                          <div className="min-w-0">
                            <p
                              className="font-semibold"
                              lang="ar"
                              translate="no"
                            >
                              {row.nameAr}
                            </p>
                            <p className="text-xs text-muted-foreground">
                              {row.nameFr}
                            </p>
                          </div>
                        </div>
                      </TableCell>

                      <TableCell>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="tabular-nums">
                            {row.communesCount}
                          </span>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            className="h-8 gap-1.5 px-2"
                            onClick={() => setPricesFor(row.wilayaCode)}
                          >
                            <Coins className="h-3.5 w-3.5" />
                            {t("communePrices")}
                            {row.customCommunes > 0 && (
                              <Badge
                                variant="secondary"
                                className="h-5 px-1.5 tabular-nums"
                              >
                                {row.customCommunes}
                              </Badge>
                            )}
                          </Button>
                        </div>
                      </TableCell>

                      <TableCell>
                        <PriceInput
                          value={row.officePrice}
                          currency={tc("currencyShort")}
                          onChange={(value) =>
                            handlePriceChange(row, "officePrice", value)
                          }
                        />
                      </TableCell>

                      <TableCell>
                        <PriceInput
                          value={row.homePrice}
                          currency={tc("currencyShort")}
                          onChange={(value) =>
                            handlePriceChange(row, "homePrice", value)
                          }
                        />
                      </TableCell>

                      <TableCell>
                        <div className="flex flex-wrap items-center gap-2">
                          <Badge
                            variant={row.isActive ? "default" : "secondary"}
                            className={
                              row.isActive
                                ? "bg-emerald-100 text-emerald-800 hover:bg-emerald-100"
                                : ""
                            }
                          >
                            {row.isActive ? t("active") : t("inactive")}
                          </Badge>

                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            className="h-8 px-2"
                            onClick={() =>
                              updateDraft(row, { isActive: !row.isActive })
                            }
                          >
                            {row.isActive ? t("disable") : t("enable")}
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        )}
      </div>

      <p className="text-xs text-muted-foreground">{t("footnote")}</p>
    </div>
  );
}

function PriceInput({
  value,
  currency,
  onChange,
}: {
  value: number;
  currency: string;
  onChange: (value: string) => void;
}) {
  return (
    <div className="flex w-36 items-center gap-2">
      <Input
        type="number"
        min={0}
        max={1_000_000}
        step={1}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="h-9 min-w-0 text-end tabular-nums"
      />
      <span className="shrink-0 text-xs text-muted-foreground">{currency}</span>
    </div>
  );
}

function StatCard({
  icon,
  label,
  value,
}: {
  icon: React.ReactNode;
  label: string;
  value: number;
}) {
  return (
    <div className="rounded-xl border bg-card p-4 shadow-sm">
      <div className="flex items-center justify-between">
        <p className="text-sm text-muted-foreground">{label}</p>
        {icon}
      </div>
      <p className="mt-3 text-2xl font-bold tabular-nums">{value}</p>
    </div>
  );
}
