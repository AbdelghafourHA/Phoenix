"use client";

import { useTranslations } from "next-intl";
import { useEffect, useMemo, useState } from "react";
import {
  useMutation,
  useQuery,
  useQueryClient,
  keepPreviousData,
} from "@tanstack/react-query";
import { useLocale } from "next-intl";
import Image from "next/image";
import {
  Search,
  RefreshCw,
  ChevronDown,
  ChevronUp,
  Package,
  Truck,
  MapPin,
  Phone,
  User,
  Loader2,
  ClipboardList,
} from "lucide-react";
import { apiClient } from "@/lib/api-client";
import { formatDateTime, formatPrice } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import ConfirmDialog from "@/components/shared/ConfirmDialog";
import DateFilterInput from "@/components/dashboard/DateFilterInput";
import { toast } from "sonner";

type Status = "pending" | "confirmed" | "shipped" | "delivered" | "cancelled";

type Item = {
  product: string;
  sku: string;
  name: string;
  image?: string | null;
  attributes?: Record<string, string>;
  unitPrice: number;
  quantity: number;
  lineTotal: number;
};

type Group = {
  _id: string;
  seller?: string;
  sellerName: string;
  items: Item[];
  subtotal: number;
  // true = this seller delivers himself and charged his own price (deliveryFee)
  ownDelivery?: boolean;
  deliveryFee?: number;
  status: Status;
  statusHistory?: {
    status: Status;
    at: string;
    by: string;
  }[];
};

type Order = {
  _id: string;
  orderNumber: string;
  createdAt: string;
  updatedAt: string;
  customer?:
    | {
        _id: string;
        name?: string;
        email?: string;
      }
    | string;
  customerInfo?: {
    name?: string;
    email?: string;
  };
  sellerGroups: Group[];
  // Seller view only: other sellers with a live part in this order
  otherSellersCount?: number;
  delivery: {
    fullName: string;
    phone: string;
    wilayaCode: number;
    wilayaNameAr: string;
    wilayaNameFr: string;
    communeNameAr: string;
    communeNameFr: string;
    type: "home" | "office";
    address?: string;
    note?: string;
  };
  paymentMethod: "cod";
  subtotal?: number;
  deliveryFee?: number;
  total?: number;
  paymentStatus?: "pending" | "paid";
  paymentCollectedAt?: string | null;
  paymentCollectedBy?:
    | {
        _id: string;
        name?: string;
        email?: string;
      }
    | string
    | null;
};

type Props = {
  scope: "seller" | "admin";
};

const statuses: Status[] = [
  "pending",
  "confirmed",
  "shipped",
  "delivered",
  "cancelled",
];

const transitions: Record<Status, Status[]> = {
  pending: ["confirmed", "cancelled"],
  confirmed: ["shipped", "cancelled"],
  shipped: ["delivered", "cancelled"],
  delivered: [],
  cancelled: [],
};

const statusClass: Record<Status, string> = {
  pending: "bg-amber-100 text-amber-800",
  confirmed: "bg-blue-100 text-blue-800",
  shipped: "bg-violet-100 text-violet-800",
  delivered: "bg-emerald-100 text-emerald-800",
  cancelled: "bg-red-100 text-red-800",
};

export default function OrdersDashboard({ scope }: Props) {
  const t = useTranslations("Dashboard.orders");
  const tc = useTranslations("Dashboard.common");
  const locale = useLocale();
  const queryClient = useQueryClient();

  const labels: Record<Status, string> = {
    pending: tc("statusPending"),
    confirmed: tc("statusConfirmed"),
    shipped: tc("statusShipped"),
    delivered: tc("statusDelivered"),
    cancelled: tc("statusCancelled"),
  };

  const isAdmin = scope === "admin";

  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [status, setStatus] = useState("all");
  const [wilaya, setWilaya] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [page, setPage] = useState(1);
  const [cancelTarget, setCancelTarget] = useState<{
    order: Order;
    group: Group;
  } | null>(null);
  const [expanded, setExpanded] = useState<string | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(search.trim());
      setPage(1);
    }, 350);

    return () => clearTimeout(timer);
  }, [search]);

  const query = useMemo(() => {
    const params = new URLSearchParams({
      page: String(page),
      limit: "15",
    });

    if (debouncedSearch) params.set("search", debouncedSearch);
    if (status !== "all") params.set("status", status);
    if (wilaya.trim()) params.set("wilaya", wilaya.trim());
    if (from) params.set("from", from);
    if (to) params.set("to", to);

    return params.toString();
  }, [page, debouncedSearch, status, wilaya, from, to]);

  const { data, isLoading, isError, isFetching, refetch } = useQuery({
    queryKey: [isAdmin ? "admin-orders" : "seller-orders", query],
    queryFn: () =>
      apiClient(`/orders/${isAdmin ? "admin" : "seller"}?${query}`),
    placeholderData: keepPreviousData,
  });

  const orders: Order[] = data?.data?.orders ?? [];
  const pagination = data?.pagination;

  const counts: Record<Status, number> = data?.data?.statusCounts ?? {
    pending: 0,
    confirmed: 0,
    shipped: 0,
    delivered: 0,
    cancelled: 0,
  };

  const updateMutation = useMutation({
    mutationFn: ({
      orderId,
      sellerGroupId,
      nextStatus,
    }: {
      orderId: string;
      sellerGroupId: string;
      nextStatus: Status;
    }) =>
      apiClient(`/orders/${orderId}/status`, {
        method: "PATCH",
        body: JSON.stringify({
          status: nextStatus,
          sellerGroupId,
        }),
      }),

    onSuccess: () => {
      toast.success(t("statusUpdated"));

      queryClient.invalidateQueries({
        queryKey: [isAdmin ? "admin-orders" : "seller-orders"],
      });

      queryClient.invalidateQueries({
        queryKey: ["orders-pending-count"],
      });
    },

    onError: (error: Error) => {
      toast.error(error.message || t("updateError"));
    },
  });

  const paymentMutation = useMutation({
    mutationFn: (orderId: string) =>
      apiClient(`/orders/${orderId}/payment`, {
        method: "PATCH",
        body: JSON.stringify({
          status: "paid",
        }),
      }),

    onSuccess: () => {
      toast.success(t("paymentCollected"));

      queryClient.invalidateQueries({
        queryKey: ["admin-orders"],
      });
    },

    onError: (error: Error) => {
      toast.error(error.message);
    },
  });

  const resetFilters = () => {
    setSearch("");
    setStatus("all");
    setWilaya("");
    setFrom("");
    setTo("");
    setPage(1);
    setExpanded(null);
  };

  const statusBadge = (value: Status) => (
    <Badge className={`${statusClass[value]} border-0`}>{labels[value]}</Badge>
  );

  const wilayaName = (order: Order) =>
    locale === "ar" ? order.delivery.wilayaNameAr : order.delivery.wilayaNameFr;

  const communeName = (order: Order) =>
    locale === "ar"
      ? order.delivery.communeNameAr
      : order.delivery.communeNameFr;

  // Seller view: other sellers still have products in this order, so this
  // part must NOT be shipped alone. Hidden once the seller's own part is
  // delivered or cancelled.
  const isMultiSeller = (order: Order) =>
    !isAdmin &&
    (order.otherSellersCount ?? 0) > 0 &&
    order.sellerGroups.some(
      (group) => group.status !== "cancelled" && group.status !== "delivered"
    );

  const changeStatus = (order: Order, group: Group, nextStatus: Status) => {
    if (nextStatus === "cancelled") {
      setCancelTarget({ order, group });
      return;
    }

    updateMutation.mutate({
      orderId: order._id,
      sellerGroupId: group._id,
      nextStatus,
    });
  };

  return (
    <div className="space-y-6">
      <ConfirmDialog
        open={cancelTarget !== null}
        onOpenChange={(open) => {
          if (!open) setCancelTarget(null);
        }}
        title={t("cancelTitle")}
        description={t("cancelDescription")}
        confirmText={t("cancelConfirm")}
        cancelText={t("cancelBack")}
        loading={updateMutation.isPending}
        onConfirm={() => {
          if (!cancelTarget) return;
          updateMutation.mutate(
            {
              orderId: cancelTarget.order._id,
              sellerGroupId: cancelTarget.group._id,
              nextStatus: "cancelled",
            },
            { onSettled: () => setCancelTarget(null) }
          );
        }}
      />

      {/* Header */}
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold">
            {isAdmin ? t("titleAdmin") : t("titleSeller")}
          </h1>

          <p className="mt-1 text-sm text-muted-foreground">
            {isAdmin ? t("subtitleAdmin") : t("subtitleSeller")}
          </p>
        </div>

        <Button
          variant="outline"
          onClick={() => refetch()}
          disabled={isFetching}
        >
          <RefreshCw
            className={`me-2 h-4 w-4 ${isFetching ? "animate-spin" : ""}`}
          />
          {tc("refresh")}
        </Button>
      </div>

      {/* Statistics */}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
        {statuses.map((s) => (
          <button
            key={s}
            onClick={() => {
              setStatus(s);
              setPage(1);
            }}
            className={`rounded-xl border bg-card p-4 text-start transition hover:border-primary ${
              status === s
                ? "border-primary ring-1 ring-primary"
                : "border-border"
            }`}
          >
            <p className="text-xs text-muted-foreground">{labels[s]}</p>

            <p className="mt-2 text-2xl font-bold tabular-nums">
              {counts[s] ?? 0}
            </p>
          </button>
        ))}
      </div>

      {/* Filters */}
      <section className="space-y-3 rounded-xl border bg-card p-4">
        <div className="relative">
          <Search className="absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />

          <Input
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder={t("searchPlaceholder")}
            className="ps-9"
          />
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <select
            value={status}
            onChange={(e) => {
              setStatus(e.target.value);
              setPage(1);
            }}
            className="h-10 rounded-md border bg-background px-3 text-sm"
          >
            <option value="all">{tc("allStatuses")}</option>

            {statuses.map((s) => (
              <option key={s} value={s}>
                {labels[s]}
              </option>
            ))}
          </select>

          <Input
            value={wilaya}
            onChange={(e) => {
              setWilaya(e.target.value);
              setPage(1);
            }}
            placeholder={t("wilayaPlaceholder")}
            inputMode="numeric"
          />

          <DateFilterInput
            value={from}
            onChange={(value) => {
              setFrom(value);
              setPage(1);
            }}
            label={t("fromDate")}
          />

          <DateFilterInput
            value={to}
            onChange={(value) => {
              setTo(value);
              setPage(1);
            }}
            label={t("toDate")}
          />
        </div>

        <div className="flex justify-end">
          <Button size="sm" variant="ghost" onClick={resetFilters}>
            {tc("clearFilters")}
          </Button>
        </div>
      </section>

      {/* Loading / Error / Empty */}
      {isLoading ? (
        <div className="flex justify-center py-20">
          <Loader2 className="h-8 w-8 animate-spin text-primary" />
        </div>
      ) : isError ? (
        <div className="rounded-xl border bg-card p-10 text-center">
          <p className="text-sm text-muted-foreground">{t("loadError")}</p>

          <Button className="mt-4" onClick={() => refetch()}>
            {tc("retry")}
          </Button>
        </div>
      ) : orders.length === 0 ? (
        <div className="rounded-xl border bg-card px-4 py-16 text-center">
          <ClipboardList className="mx-auto mb-3 h-10 w-10 text-muted-foreground" />

          <p className="font-semibold">{t("noMatches")}</p>

          <p className="mt-1 text-sm text-muted-foreground">
            {t("noMatchesHint")}
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {/* Orders */}
          {orders.map((order) => {
            const isOpen = expanded === order._id;

            return (
              <article
                key={order._id}
                className="overflow-hidden rounded-xl border bg-card"
              >
                <div className="flex flex-col gap-4 p-4 sm:p-5">
                  {/* Order header */}
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <p className="text-xs text-muted-foreground">
                        {t("orderNumber")}
                      </p>

                      <h2 className="mt-1 font-bold">{order.orderNumber}</h2>

                      {isMultiSeller(order) && (
                        <Badge
                          variant="outline"
                          className="mt-2 gap-1 border-amber-400 bg-amber-50 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300"
                        >
                          <Package className="h-3 w-3" />
                          {t("multiSellerBadge")}
                        </Badge>
                      )}

                      <p className="mt-1 text-xs text-muted-foreground">
                        {formatDateTime(order.createdAt)}
                      </p>
                    </div>

                    <div className="flex flex-wrap gap-2">
                      {order.sellerGroups.map((group) => (
                        <span
                          key={group._id}
                          className="inline-flex items-center gap-1.5"
                        >
                          {isAdmin && order.sellerGroups.length > 1 && (
                            <span className="text-xs text-muted-foreground">
                              {group.sellerName}
                            </span>
                          )}
                          {statusBadge(group.status)}
                        </span>
                      ))}
                    </div>
                  </div>

                  {/* Admin customer information */}
                  {isAdmin && (
                    <div className="rounded-lg bg-muted/50 p-3 text-sm">
                      <p className="font-semibold">{order.delivery.fullName}</p>

                      <p className="text-muted-foreground">
                        {order.customerInfo?.email ??
                          (typeof order.customer === "object"
                            ? order.customer?.email
                            : "")}
                      </p>
                    </div>
                  )}

                  {/* Summary */}
                  <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-3">
                    <div className="flex flex-wrap gap-x-5 gap-y-1 text-sm text-muted-foreground">
                      <span className="inline-flex items-center gap-1">
                        <Package className="h-4 w-4" />
                        {tc("pieces", {
                          count: order.sellerGroups.reduce(
                            (n, g) =>
                              n + g.items.reduce((a, i) => a + i.quantity, 0),
                            0
                          ),
                        })}
                      </span>

                      {isAdmin && (
                        <span>
                          {t("totalLabel")}{" "}
                          <b className="text-foreground">
                            {formatPrice(order.total ?? 0, locale)}
                          </b>
                        </span>
                      )}

                      <span>
                        {order.paymentMethod === "cod"
                          ? t("cod")
                          : order.paymentMethod}
                      </span>
                    </div>

                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => setExpanded(isOpen ? null : order._id)}
                    >
                      {isOpen ? t("hideDetails") : t("showDetails")}

                      {isOpen ? (
                        <ChevronUp className="me-2 h-4 w-4" />
                      ) : (
                        <ChevronDown className="me-2 h-4 w-4" />
                      )}
                    </Button>
                  </div>
                </div>

                {/* Expanded details */}
                {isOpen && (
                  <div className="space-y-5 border-t bg-muted/20 p-4 sm:p-5">
                    {isMultiSeller(order) && (
                      <div
                        role="note"
                        className="flex items-start gap-3 rounded-lg border border-amber-400 bg-amber-50 p-4 text-sm text-amber-900 dark:bg-amber-950/40 dark:text-amber-200"
                      >
                        <Package className="mt-0.5 h-5 w-5 shrink-0" />
                        <div>
                          <p className="font-semibold">
                            {t("multiSellerTitle")}
                          </p>
                          <p className="mt-1">
                            {t("multiSellerBody", {
                              count: order.otherSellersCount ?? 0,
                            })}
                          </p>
                        </div>
                      </div>
                    )}

                    {/* Seller groups */}
                    {order.sellerGroups.map((group) => (
                      <section
                        key={group._id}
                        className="rounded-lg border bg-card p-4"
                      >
                        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <h3 className="font-semibold">
                              {group.sellerName}
                            </h3>

                            <p className="text-xs text-muted-foreground">
                              {t("differentProducts", {
                                count: group.items.length,
                              })}
                            </p>
                          </div>

                          {statusBadge(group.status)}
                        </div>

                        {/* Items */}
                        <div className="space-y-3">
                          {group.items.map((item, index) => (
                            <div
                              key={`${item.sku}-${index}`}
                              className="flex items-center gap-3 border-b pb-3 last:border-0 last:pb-0"
                            >
                              {item.image ? (
                                <Image
                                  src={item.image}
                                  alt=""
                                  width={56}
                                  height={56}
                                  sizes="56px"
                                  className="h-14 w-14 rounded-md border object-cover"
                                />
                              ) : (
                                <div className="flex h-14 w-14 items-center justify-center rounded-md bg-muted">
                                  <Package className="h-5 w-5" />
                                </div>
                              )}

                              <div className="min-w-0 flex-1">
                                <p className="text-sm font-medium">
                                  {item.name}
                                </p>

                                <p className="text-xs text-muted-foreground">
                                  {t("skuQuantity", {
                                    sku: item.sku,
                                    quantity: item.quantity,
                                  })}
                                </p>

                                {Object.entries(item.attributes ?? {}).map(
                                  ([key, value]) => (
                                    <p
                                      key={key}
                                      className="text-xs text-muted-foreground"
                                    >
                                      {key}: {value}
                                    </p>
                                  )
                                )}
                              </div>

                              <div className="text-end text-sm font-semibold">
                                {formatPrice(item.lineTotal, locale)}
                              </div>
                            </div>
                          ))}
                        </div>

                        {/* Seller subtotal and actions */}
                        <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t pt-3">
                          <div className="space-y-1 text-sm">
                            <p>
                              {t("sellerTotal")}{" "}
                              <b
                                className={
                                  group.status === "cancelled"
                                    ? "text-muted-foreground line-through"
                                    : undefined
                                }
                              >
                                {formatPrice(group.subtotal, locale)}
                              </b>
                            </p>
                            {group.ownDelivery &&
                              group.status !== "cancelled" && (
                                <>
                                  <p>
                                    {t("ownDeliveryFee")}{" "}
                                    <b>
                                      {formatPrice(
                                        group.deliveryFee ?? 0,
                                        locale
                                      )}
                                    </b>
                                  </p>
                                  <p className="text-muted-foreground">
                                    {t("toCollect")}{" "}
                                    <b className="text-foreground">
                                      {formatPrice(
                                        group.subtotal +
                                          (group.deliveryFee ?? 0),
                                        locale
                                      )}
                                    </b>
                                  </p>
                                </>
                              )}
                          </div>

                          <div className="flex flex-wrap gap-2">
                            {transitions[group.status].map((next) => (
                              <Button
                                key={next}
                                size="sm"
                                variant={
                                  next === "cancelled"
                                    ? "destructive"
                                    : "default"
                                }
                                disabled={updateMutation.isPending}
                                onClick={() => changeStatus(order, group, next)}
                              >
                                {next === "confirmed"
                                  ? t("confirmOrder")
                                  : next === "shipped"
                                  ? t("markShipped")
                                  : next === "delivered"
                                  ? t("markDelivered")
                                  : t("cancelPart")}
                              </Button>
                            ))}
                          </div>
                        </div>

                        {/* History */}
                        {group.statusHistory?.length ? (
                          <details className="mt-3 text-xs text-muted-foreground">
                            <summary className="cursor-pointer font-medium">
                              {t("statusLog")}
                            </summary>

                            <ul className="mt-2 space-y-1">
                              {group.statusHistory.map((h, i) => (
                                <li key={i}>
                                  {labels[h.status]} — {formatDateTime(h.at)} (
                                  {h.by})
                                </li>
                              ))}
                            </ul>
                          </details>
                        ) : null}
                      </section>
                    ))}

                    {/* Shared shipment */}
                    <section className="rounded-lg border bg-card p-4">
                      <h3 className="mb-3 flex items-center gap-2 font-semibold">
                        <Truck className="h-4 w-4" />
                        {t("sharedShipment")}
                      </h3>

                      <div className="grid gap-2 text-sm sm:grid-cols-2">
                        <p className="flex items-center gap-2">
                          <User className="h-4 w-4 text-muted-foreground" />
                          {order.delivery.fullName}
                        </p>

                        <p className="flex items-center gap-2">
                          <Phone className="h-4 w-4 text-muted-foreground" />
                          {order.delivery.phone}
                        </p>

                        <p className="flex items-center gap-2">
                          <MapPin className="h-4 w-4 text-muted-foreground" />
                          {wilayaName(order)} — {communeName(order)}
                        </p>

                        <p>
                          {order.delivery.type === "home"
                            ? t("homeDelivery")
                            : t("officeDelivery")}
                        </p>

                        {order.delivery.address && (
                          <p className="sm:col-span-2">
                            {t("address", { address: order.delivery.address })}
                          </p>
                        )}

                        {order.delivery.note && (
                          <p className="sm:col-span-2">
                            {t("note", { note: order.delivery.note })}
                          </p>
                        )}
                      </div>
                    </section>

                    {/* Admin financial summary */}
                    {isAdmin && (
                      <section className="rounded-lg border bg-card p-4">
                        <h3 className="mb-3 font-semibold">
                          {t("paymentSummary")}
                        </h3>

                        <div className="space-y-2 text-sm">
                          <div className="flex justify-between">
                            <span>{t("productsTotal")}</span>
                            <span>
                              {formatPrice(order.subtotal ?? 0, locale)}
                            </span>
                          </div>

                          {(() => {
                            // Fees of the sellers who deliver themselves (still active)
                            const ownFees = order.sellerGroups.reduce(
                              (sum, g) =>
                                sum +
                                (g.ownDelivery && g.status !== "cancelled"
                                  ? g.deliveryFee ?? 0
                                  : 0),
                              0
                            );
                            return (
                              <>
                                <div className="flex justify-between">
                                  <span>{t("deliveryOnce")}</span>
                                  <span>
                                    {formatPrice(
                                      (order.deliveryFee ?? 0) - ownFees,
                                      locale
                                    )}
                                  </span>
                                </div>
                                {ownFees > 0 && (
                                  <div className="flex justify-between">
                                    <span>{t("deliveryBySellers")}</span>
                                    <span>{formatPrice(ownFees, locale)}</span>
                                  </div>
                                )}
                              </>
                            );
                          })()}

                          <div className="flex justify-between border-t pt-2 font-bold">
                            <span>{t("total")}</span>
                            <span>{formatPrice(order.total ?? 0, locale)}</span>
                          </div>
                        </div>

                        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t pt-4">
                          <div>
                            <p className="text-sm font-semibold">
                              {t("codStatus")}
                            </p>

                            <p className="text-xs text-muted-foreground">
                              {order.paymentStatus === "paid"
                                ? t("collected")
                                : t("notCollected")}
                            </p>
                          </div>

                          {order.paymentStatus !== "paid" &&
                            order.sellerGroups.length > 0 &&
                            order.sellerGroups.some(
                              (group) => group.status === "delivered"
                            ) &&
                            order.sellerGroups.every(
                              (group) =>
                                group.status === "delivered" ||
                                group.status === "cancelled"
                            ) && (
                              <Button
                                size="sm"
                                disabled={paymentMutation.isPending}
                                onClick={() =>
                                  paymentMutation.mutate(order._id)
                                }
                              >
                                {t("confirmCollection")}
                              </Button>
                            )}
                        </div>
                        {order.paymentStatus === "paid" && (
                          <div className="mt-4 space-y-2 border-t pt-4 text-sm">
                            <p>
                              <span className="text-muted-foreground">
                                {t("collectedAt")}{" "}
                              </span>
                              <b>
                                {order.paymentCollectedAt
                                  ? formatDateTime(order.paymentCollectedAt)
                                  : tc("notAvailable")}
                              </b>
                            </p>

                            <p>
                              <span className="text-muted-foreground">
                                {t("collectedBy")}{" "}
                              </span>
                              <b>
                                {typeof order.paymentCollectedBy === "object"
                                  ? order.paymentCollectedBy?.name ||
                                    order.paymentCollectedBy?.email ||
                                    tc("notAvailable")
                                  : order.paymentCollectedBy ||
                                    tc("notAvailable")}
                              </b>
                            </p>
                          </div>
                        )}
                      </section>
                    )}
                  </div>
                )}
              </article>
            );
          })}

          {/* Pagination */}
          {pagination && pagination.totalPages > 1 && (
            <div className="flex items-center justify-center gap-3 pt-3">
              <Button
                variant="outline"
                disabled={page <= 1 || isFetching}
                onClick={() => setPage((p) => p - 1)}
              >
                {tc("previous")}
              </Button>

              <span className="text-sm tabular-nums">
                {page} / {pagination.totalPages}
              </span>

              <Button
                variant="outline"
                disabled={page >= pagination.totalPages || isFetching}
                onClick={() => setPage((p) => p + 1)}
              >
                {tc("next")}
              </Button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
