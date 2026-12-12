"use client";

import { useLocale, useTranslations } from "next-intl";
import { useState, type ReactNode } from "react";
import {
  Banknote,
  Clock,
  ShoppingBag,
  Store,
  UserPlus,
  Wallet,
} from "lucide-react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Link } from "@/i18n/navigation";
import { apiClient } from "@/lib/api-client";
import { formatPrice } from "@/lib/format";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

// The "Overview" page of the seller and of the admin.
// The numbers come from GET /analytics/seller|admin (see analyticsController).

type Scope = "seller" | "admin";
type Status = "pending" | "confirmed" | "shipped" | "delivered" | "cancelled";

interface DayPoint {
  date: string; // "2026-12-07" (Algiers time)
  sales: number;
  orders: number;
}

interface RankItem {
  _id: string | number;
  name?: string;
  nameAr?: string;
  nameFr?: string;
  quantity?: number;
  stock?: number;
  sales?: number;
  orders?: number;
}

interface Analytics {
  days: number;
  summary: Record<string, number>;
  byStatus: Record<Status, { count: number; sales: number }>;
  daily: DayPoint[];
  topProducts?: RankItem[];
  lowStock?: RankItem[];
  topSellers?: RankItem[];
  topWilayas?: RankItem[];
}

const PERIOD_DAYS = [7, 30, 90] as const;

const STATUS_COLORS: Record<Status, string> = {
  pending: "bg-amber",
  confirmed: "bg-sky-500",
  shipped: "bg-violet-500",
  delivered: "bg-emerald-500",
  cancelled: "bg-muted-foreground/40",
};

const STATUS_ORDER: Status[] = [
  "pending",
  "confirmed",
  "shipped",
  "delivered",
  "cancelled",
];

const INTL_LOCALES: Record<string, string> = {
  ar: "ar-DZ",
  fr: "fr-DZ",
  en: "en-US",
};

// Money, numbers and dates in the language of the page
function useFormatters() {
  const locale = useLocale();
  const intlLocale = INTL_LOCALES[locale] ?? "en-US";

  return {
    money: (amount: number) => formatPrice(amount, locale),
    count: (value: number) => new Intl.NumberFormat(intlLocale).format(value),
    // The date is already the Algiers day: format it as UTC so it never shifts
    formatDay: (date: string, long = false) =>
      new Intl.DateTimeFormat(intlLocale, {
        weekday: long ? "long" : undefined,
        day: "numeric",
        month: long ? "long" : "short",
        timeZone: "UTC",
      }).format(new Date(`${date}T12:00:00Z`)),
  };
}

// ---------------------------------------------------------------------------
// Small building blocks
// ---------------------------------------------------------------------------

function StatCard({
  label,
  value,
  icon,
  href,
  highlight,
}: {
  label: string;
  value: string;
  icon: ReactNode;
  href?: string;
  highlight?: boolean;
}) {
  const body = (
    <Card
      size="sm"
      className={`h-full ${highlight ? "ring-2 ring-amber/60" : ""} ${
        href ? "transition-colors hover:bg-secondary/40" : ""
      }`}
    >
      <CardContent className="flex items-center gap-3">
        <span className="hidden h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-secondary text-primary sm:flex [&_svg]:h-5 [&_svg]:w-5">
          {icon}
        </span>
        <div className="min-w-0">
          <p className="text-xs text-muted-foreground">{label}</p>
          <p className="text-base font-bold tabular-nums sm:text-lg">{value}</p>
        </div>
      </CardContent>
    </Card>
  );

  return href ? (
    <Link
      href={href}
      className="block focus:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-xl"
    >
      {body}
    </Link>
  ) : (
    body
  );
}

function PeriodPicker({
  value,
  onChange,
}: {
  value: number;
  onChange: (days: number) => void;
}) {
  const t = useTranslations("Dashboard.overview");
  const periodLabels: Record<(typeof PERIOD_DAYS)[number], string> = {
    7: t("days7"),
    30: t("days30"),
    90: t("days90"),
  };
  return (
    <div
      role="group"
      aria-label={t("period")}
      className="inline-flex rounded-lg bg-secondary p-1"
    >
      {PERIOD_DAYS.map((period) => (
        <button
          key={period}
          type="button"
          onClick={() => onChange(period)}
          aria-pressed={value === period}
          className={`cursor-pointer rounded-md px-3 py-1.5 text-sm transition-colors ${
            value === period
              ? "bg-white font-semibold shadow-sm"
              : "text-muted-foreground hover:text-foreground"
          }`}
        >
          {periodLabels[period]}
        </button>
      ))}
    </div>
  );
}

// Bars, one per day. Hover (or tap) a bar to read that day.
function SalesChart({ days }: { days: DayPoint[] }) {
  const t = useTranslations("Dashboard.overview");
  const { money, formatDay } = useFormatters();
  const [active, setActive] = useState<number | null>(null);

  const max = Math.max(1, ...days.map((day) => day.sales));
  const totalSales = days.reduce((sum, day) => sum + day.sales, 0);
  const totalOrders = days.reduce((sum, day) => sum + day.orders, 0);
  const shown = active !== null ? days[active] : undefined;

  const best = days.reduce<DayPoint | null>(
    (top, day) => (day.sales > (top?.sales ?? 0) ? day : top),
    null
  );

  const summary = best
    ? t("chartSummaryBest", {
        sales: money(totalSales),
        orders: totalOrders,
        day: formatDay(best.date, true),
        best: money(best.sales),
      })
    : t("chartSummary", { sales: money(totalSales), orders: totalOrders });

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex flex-wrap items-baseline justify-between gap-2">
          <span>{t("dailySales")}</span>
          <span className="text-sm font-normal text-muted-foreground tabular-nums">
            {shown
              ? t("dayDetail", {
                  day: formatDay(shown.date, true),
                  sales: money(shown.sales),
                  orders: shown.orders,
                })
              : t("totalDetail", {
                  sales: money(totalSales),
                  orders: totalOrders,
                })}
          </span>
        </CardTitle>
      </CardHeader>
      <CardContent>
        {totalSales === 0 ? (
          <p className="py-12 text-center text-sm text-muted-foreground">
            {t("noSalesYet")}
          </p>
        ) : (
          <>
            {/* The time runs left to right, like every chart */}
            <div
              dir="ltr"
              role="img"
              aria-label={summary}
              className="flex h-48 items-end gap-px"
              onMouseLeave={() => setActive(null)}
            >
              {days.map((day, index) => (
                <button
                  key={day.date}
                  type="button"
                  tabIndex={-1}
                  aria-hidden="true"
                  onMouseEnter={() => setActive(index)}
                  onClick={() => setActive(index)}
                  className="group flex h-full min-w-0 flex-1 cursor-pointer items-end"
                >
                  <span
                    className={`block w-full rounded-t-sm transition-colors ${
                      day.sales === 0
                        ? "bg-muted"
                        : active === index
                        ? "bg-primary"
                        : "bg-primary/60 group-hover:bg-primary"
                    }`}
                    style={{
                      height: `${
                        day.sales === 0
                          ? 2
                          : Math.max(4, (day.sales / max) * 100)
                      }%`,
                    }}
                  />
                </button>
              ))}
            </div>
            <div
              dir="ltr"
              className="mt-2 flex justify-between text-xs text-muted-foreground"
            >
              <span dir="auto">{formatDay(days[0].date)}</span>
              <span dir="auto">{formatDay(days[days.length - 1].date)}</span>
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}

function ListCard({
  title,
  link,
  children,
}: {
  title: string;
  link?: { href: string; label: string };
  children: ReactNode;
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center justify-between gap-2">
          <span>{title}</span>
          {link && (
            <Link
              href={link.href}
              className="text-xs font-normal text-primary hover:underline"
            >
              {link.label}
            </Link>
          )}
        </CardTitle>
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  );
}

const Empty = ({ text }: { text: string }) => (
  <p className="py-6 text-center text-sm text-muted-foreground">{text}</p>
);

function StatusBreakdown({
  byStatus,
}: {
  byStatus: Record<Status, { count: number; sales: number }>;
}) {
  const t = useTranslations("Dashboard.overview");
  const tc = useTranslations("Dashboard.common");
  const { count } = useFormatters();
  const statusLabels: Record<Status, string> = {
    pending: tc("statusPending"),
    confirmed: tc("statusConfirmed"),
    shipped: tc("statusShipped"),
    delivered: tc("statusDelivered"),
    cancelled: tc("statusCancelled"),
  };
  const total = STATUS_ORDER.reduce((sum, s) => sum + byStatus[s].count, 0);
  if (total === 0) return <Empty text={t("noOrders")} />;

  return (
    <ul className="space-y-3">
      {STATUS_ORDER.map((status) => {
        const { count: amount } = byStatus[status];
        return (
          <li key={status}>
            <div className="flex items-center justify-between text-sm">
              <span>{statusLabels[status]}</span>
              <span className="font-semibold tabular-nums">
                {count(amount)}
              </span>
            </div>
            <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-secondary">
              <div
                className={`h-full rounded-full ${STATUS_COLORS[status]}`}
                style={{ width: `${(amount / total) * 100}%` }}
              />
            </div>
          </li>
        );
      })}
    </ul>
  );
}

// 1. Name  ......  value
//    small line
function RankList({
  items,
  empty,
}: {
  items: { key: string | number; label: string; value: string; sub?: string }[];
  empty: string;
}) {
  if (items.length === 0) return <Empty text={empty} />;

  return (
    <ol className="space-y-3">
      {items.map((item, index) => (
        <li key={item.key} className="flex items-center gap-3">
          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-secondary text-xs font-semibold tabular-nums">
            {index + 1}
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium">{item.label}</p>
            {item.sub && (
              <p className="text-xs text-muted-foreground">{item.sub}</p>
            )}
          </div>
          <span className="shrink-0 text-sm font-semibold tabular-nums">
            {item.value}
          </span>
        </li>
      ))}
    </ol>
  );
}

function LoadingState() {
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {Array.from({ length: 4 }, (_, index) => (
          <Skeleton key={index} className="h-[74px] rounded-xl" />
        ))}
      </div>
      <Skeleton className="h-72 rounded-xl" />
      <div className="grid gap-4 lg:grid-cols-3">
        {Array.from({ length: 3 }, (_, index) => (
          <Skeleton key={index} className="h-56 rounded-xl" />
        ))}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// The page
// ---------------------------------------------------------------------------

export default function OverviewDashboard({ scope }: { scope: Scope }) {
  const t = useTranslations("Dashboard.overview");
  const tc = useTranslations("Dashboard.common");
  const { money, count } = useFormatters();
  const locale = useLocale();
  const [days, setDays] = useState(30);

  const { data, isLoading, isError, isFetching, refetch } = useQuery({
    queryKey: ["analytics", scope, days],
    queryFn: () => apiClient(`/analytics/${scope}?days=${days}`),
    // Switching the period keeps the old numbers on screen until the new ones arrive
    placeholderData: keepPreviousData,
    staleTime: 60_000,
    // New orders show up without reloading the page (only while the tab is visible)
    refetchInterval: 120_000,
    refetchIntervalInBackground: false,
  });

  const analytics: Analytics | undefined = data?.data;
  const summary = analytics?.summary;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">{tc("overview")}</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {scope === "seller"
              ? t("subtitleSeller")
              : t("subtitleAdmin")}
          </p>
        </div>
        <PeriodPicker value={days} onChange={setDays} />
      </div>

      {isLoading ? (
        <LoadingState />
      ) : isError && !analytics ? (
        <Card>
          <CardContent className="py-10 text-center">
            <p className="text-sm text-destructive">{t("loadError")}</p>
            <button
              type="button"
              onClick={() => refetch()}
              className="mt-3 cursor-pointer text-sm text-primary hover:underline"
            >
              {tc("retry")}
            </button>
          </CardContent>
        </Card>
      ) : analytics && summary ? (
        <div
          className={`space-y-6 transition-opacity ${
            isFetching ? "opacity-70" : ""
          }`}
        >
          <div
            className={`grid grid-cols-2 gap-3 ${
              scope === "seller" ? "lg:grid-cols-4" : "lg:grid-cols-3"
            }`}
          >
            <StatCard
              label={t("sales")}
              value={money(summary.sales)}
              icon={<Wallet />}
            />
            <StatCard
              label={t("collectedStat")}
              value={money(summary.collected)}
              icon={<Banknote />}
            />
            <StatCard
              label={tc("orders")}
              value={count(summary.orders)}
              icon={<ShoppingBag />}
            />
            <StatCard
              label={t("awaiting")}
              value={count(summary.pending)}
              icon={<Clock />}
              href={scope === "seller" ? "/seller/orders" : "/admin/orders"}
              highlight={summary.pending > 0}
            />
            {scope === "admin" && (
              <>
                <StatCard
                  label={t("newCustomers")}
                  value={count(summary.newCustomers)}
                  icon={<UserPlus />}
                />
                <StatCard
                  label={t("activeSellers")}
                  value={count(summary.activeSellers)}
                  icon={<Store />}
                />
              </>
            )}
          </div>

          <SalesChart days={analytics.daily} />

          <div className="grid gap-4 lg:grid-cols-3">
            <ListCard title={t("orderStatus")}>
              <StatusBreakdown byStatus={analytics.byStatus} />
            </ListCard>

            {scope === "seller" ? (
              <>
                <ListCard title={t("bestSelling")}>
                  <RankList
                    empty={tc("noSalesPeriod")}
                    items={(analytics.topProducts ?? []).map((item) => ({
                      key: item._id,
                      label: item.name ?? "",
                      value: money(item.sales ?? 0),
                      sub: tc("pieces", { count: item.quantity ?? 0 }),
                    }))}
                  />
                </ListCard>

                <ListCard
                  title={tc("lowStock")}
                  link={{ href: "/seller/products", label: tc("products") }}
                >
                  <RankList
                    empty={t("lowStockEmpty")}
                    items={(analytics.lowStock ?? []).map((item) => ({
                      key: item._id,
                      label: item.name ?? "",
                      value:
                        (item.stock ?? 0) === 0
                          ? t("soldOut")
                          : t("remaining", { count: count(item.stock ?? 0) }),
                    }))}
                  />
                </ListCard>
              </>
            ) : (
              <>
                <ListCard title={t("topSellers")}>
                  <RankList
                    empty={tc("noSalesPeriod")}
                    items={(analytics.topSellers ?? []).map((item) => ({
                      key: item._id,
                      label: item.name ?? "",
                      value: money(item.sales ?? 0),
                      sub: t("ordersCount", { count: item.orders ?? 0 }),
                    }))}
                  />
                </ListCard>

                <ListCard title={t("salesByWilaya")}>
                  <RankList
                    empty={tc("noSalesPeriod")}
                    items={(analytics.topWilayas ?? []).map((item) => ({
                      key: item._id,
                      label:
                        (locale === "ar" ? item.nameAr : item.nameFr) ??
                        item.nameAr ??
                        "",
                      value: money(item.sales ?? 0),
                      sub: t("ordersCount", { count: item.orders ?? 0 }),
                    }))}
                  />
                </ListCard>
              </>
            )}
          </div>

          <p className="text-xs text-muted-foreground">
            {t("footnote")}
          </p>
        </div>
      ) : null}
    </div>
  );
}
