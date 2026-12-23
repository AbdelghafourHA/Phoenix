"use client";

import {
  useQuery,
  keepPreviousData,
  useMutation,
  useQueryClient,
} from "@tanstack/react-query";
import { toast } from "sonner";
import { useTranslations, useLocale } from "next-intl";
import {
  Loader2,
  Package,
  ChevronDown,
  ChevronUp,
  ChevronRight,
  ChevronLeft,
  ShoppingBag,
  MapPin,
  Phone,
  User,
  Truck,
  Star,
} from "lucide-react";
import { useState } from "react";
import Image from "next/image";
import AuthGuard from "@/components/dashboard/AuthGuard";
import { apiClient } from "@/lib/api-client";
import { formatDate, formatPrice } from "@/lib/format";
import { Link } from "@/i18n/navigation";
import { Button } from "@/components/ui/button";
import { useSearchParams } from "next/navigation";
import { useRouter } from "@/i18n/navigation";
import Reveal from "@/components/shared/Reveal";
import { orderItemName } from "@/lib/product-name";
import { productPath } from "@/lib/product-url";
import ConfirmDialog from "@/components/shared/ConfirmDialog";

type OrderItem = {
  // The product (to link to its reviews once the order is delivered)
  product?: string;
  sku: string;
  name: string;
  // The French / English names at the time of the order
  nameFr?: string;
  nameEn?: string;
  image: string | null;
  attributes: Record<string, string>;
  originalPrice: number;
  unitPrice: number;
  quantity: number;
  lineTotal: number;
};

type SellerGroup = {
  _id?: string;
  sellerName: string;
  status: string;
  subtotal: number;
  // true = this seller delivers himself and charged his own price (deliveryFee)
  ownDelivery?: boolean;
  deliveryFee?: number;
  itemsCount?: number;
  image?: string | null;
  items?: OrderItem[];
};

type Order = {
  _id: string;
  orderNumber: string;
  status: string;
  subtotal: number;
  deliveryFee: number;
  total: number;
  paymentMethod: "cod";
  createdAt: string;
  sellerGroups: SellerGroup[];
  delivery?: {
    fullName: string;
    phone: string;
    wilayaNameFr: string;
    wilayaNameAr: string;
    communeNameFr: string;
    communeNameAr: string;
    type: "office" | "home";
    address: string;
    note: string;
  };
  paymentStatus?: "pending" | "paid";
};

function getPageList(current: number, total: number): (number | "dots")[] {
  if (total <= 7) {
    return Array.from({ length: total }, (_, i) => i + 1);
  }

  const pages: (number | "dots")[] = [1];
  const start = Math.max(2, current - 1);
  const end = Math.min(total - 1, current + 1);

  if (start > 2) pages.push("dots");

  for (let i = start; i <= end; i++) {
    pages.push(i);
  }

  if (end < total - 1) pages.push("dots");

  pages.push(total);

  return pages;
}

function OrdersContent() {
  const t = useTranslations("Orders");
  const locale = useLocale();

  const searchParams = useSearchParams();
  const router = useRouter();

  const queryClient = useQueryClient();

  const cancelOrderMutation = useMutation({
    mutationFn: (orderId: string) =>
      apiClient(`/orders/${orderId}/status`, {
        method: "PATCH",
        body: JSON.stringify({
          status: "cancelled",
        }),
      }),

    onSuccess: () => {
      toast.success(t("cancelSuccess"));

      queryClient.invalidateQueries({
        queryKey: ["my-orders"],
      });

      queryClient.invalidateQueries({
        queryKey: ["my-order-details"],
      });
    },

    onError: (error: Error) => {
      toast.error(error.message || t("cancelError"));
    },
  });

  const currentPage = Math.max(
    1,
    Math.floor(Number(searchParams.get("page"))) || 1,
  );

  const [expandedOrder, setExpandedOrder] = useState<string | null>(null);
  const [cancelOrderId, setCancelOrderId] = useState<string | null>(null);

  // Fetch the customer's order history
  const { data, isLoading, isError, refetch, isFetching } = useQuery({
    queryKey: ["my-orders", currentPage],
    queryFn: () => apiClient(`/orders/my?page=${currentPage}&limit=10`),
    placeholderData: keepPreviousData,
  });

  // Fetch full details only for the expanded order
  const {
    data: orderDetails,
    isLoading: isOrderLoading,
    isError: isOrderError,
    refetch: refetchOrder,
  } = useQuery({
    queryKey: ["my-order-details", expandedOrder],
    queryFn: () => apiClient(`/orders/my/${expandedOrder}`),
    enabled: !!expandedOrder,
  });

  const pagination = data?.pagination;

  const pageList = pagination
    ? getPageList(currentPage, pagination.totalPages)
    : [];

  const orders: Order[] = data?.data?.orders ?? [];
  const detailedOrder: Order | undefined = orderDetails?.data?.order;

  const statusColor = (status: string) => {
    switch (status) {
      case "delivered":
        return "bg-green-500/10 text-green-600";
      case "cancelled":
        return "bg-destructive/10 text-destructive";
      case "shipped":
        return "bg-blue-500/10 text-blue-600";
      case "confirmed":
        return "bg-primary/10 text-primary";
      default:
        return "bg-yellow-500/10 text-yellow-700";
    }
  };

  const toggleOrder = (orderNumber: string) => {
    setExpandedOrder((current) =>
      current === orderNumber ? null : orderNumber,
    );
  };

  const handlePageChange = (newPage: number) => {
    setExpandedOrder(null);

    const params = new URLSearchParams(searchParams.toString());

    if (newPage === 1) {
      params.delete("page");
    } else {
      params.set("page", String(newPage));
    }

    const query = params.toString();

    router.push(`/profile/orders${query ? `?${query}` : ""}`, {
      scroll: false,
    });

    window.scrollTo({
      top: 0,
      behavior: "smooth",
    });
  };

  if (isLoading) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  if (isError) {
    return (
      <div className="container mx-auto max-w-xl px-4 py-16 text-center">
        <p>{t("loadError")}</p>
        <Button
          onClick={() => refetch()}
          className="mt-5 rounded-full shadow-flame"
        >
          {t("retry")}
        </Button>
      </div>
    );
  }

  return (
    <div className="container mx-auto max-w-5xl px-4 py-10">
      <ConfirmDialog
        open={cancelOrderId !== null}
        onOpenChange={(open) => {
          if (!open) setCancelOrderId(null);
        }}
        title={t("cancelOrder")}
        description={t("cancelConfirm")}
        confirmText={t("cancelOrder")}
        cancelText={t("keepOrder")}
        loading={cancelOrderMutation.isPending}
        onConfirm={() => {
          if (cancelOrderId) {
            cancelOrderMutation.mutate(cancelOrderId, {
              onSettled: () => setCancelOrderId(null),
            });
          }
        }}
      />

      <div className="anim-up mb-8">
        <h1 className="text-3xl font-bold sm:text-4xl">{t("title")}</h1>
        <p className="mt-2 text-sm text-muted-foreground">{t("subtitle")}</p>
      </div>

      {orders.length === 0 ? (
        <Reveal delay={80}>
          <div className="flex min-h-[40vh] flex-col items-center justify-center text-center">
            <span className="mb-5 flex h-24 w-24 items-center justify-center rounded-full bg-peach text-primary">
              <ShoppingBag className="h-11 w-11" strokeWidth={1.6} />
            </span>

            <h2 className="text-xl font-bold">{t("emptyTitle")}</h2>

            <p className="mt-2 text-muted-foreground">
              {t("emptyDescription")}
            </p>

            <Link
              href="/products"
              className="mt-6 inline-flex h-11 items-center justify-center rounded-full bg-primary px-6 text-sm font-medium text-primary-foreground shadow-flame active:scale-95"
            >
              {t("shopNow")}
            </Link>
          </div>
        </Reveal>
      ) : (
        <Reveal delay={80}>
          <div className="space-y-5">
            {orders.map((order) => {
              const isExpanded = expandedOrder === order.orderNumber;

              return (
                <div
                  key={order._id}
                  className="overflow-hidden rounded-[26px] bg-white shadow-card ring-1 ring-black/[0.04] transition-shadow hover:shadow-lift"
                >
                  {/* Order summary */}
                  <div className="p-5 sm:p-6">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <p className="text-xs text-muted-foreground">
                          {t("orderNumber")}
                        </p>

                        <h2 className="mt-1 font-bold">{order.orderNumber}</h2>

                        <p className="mt-1 text-xs text-muted-foreground">
                          {formatDate(order.createdAt)}
                        </p>
                      </div>

                      <span
                        className={`rounded-full px-3 py-1 text-xs font-semibold ${statusColor(
                          order.status,
                        )}`}
                      >
                        {t(`status.${order.status}`)}
                      </span>
                    </div>

                    {/* Seller groups summary */}
                    <div className="my-5 flex flex-wrap gap-3">
                      {order.sellerGroups.map((group, index) => (
                        <div
                          key={`${group.sellerName}-${index}`}
                          className="flex items-center gap-2 rounded-xl bg-secondary px-3 py-2"
                        >
                          <Package className="h-4 w-4 text-muted-foreground" />

                          <div>
                            <p className="text-xs font-medium">
                              {group.sellerName}
                            </p>

                            <p className="text-xs text-muted-foreground">
                              {t("items", { count: group.itemsCount ?? 0 })}
                            </p>
                          </div>
                        </div>
                      ))}
                    </div>

                    {/* Total + expand button */}
                    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
                      <div>
                        <p className="text-xs text-muted-foreground">
                          {t("total")}
                        </p>

                        {/* A fully cancelled order has total 0 in the API: say so instead */}
                        {order.status === "cancelled" ? (
                          <p className="text-lg font-bold text-muted-foreground">
                            {t("status.cancelled")}
                          </p>
                        ) : (
                          <p className="text-lg font-bold">
                            {formatPrice(order.total, locale)}
                          </p>
                        )}

                        <p className="text-xs text-muted-foreground">
                          {order.status === "cancelled" &&
                          order.paymentStatus !== "paid"
                            ? t("nothingToPay")
                            : t(
                                order.paymentStatus === "paid"
                                  ? "codPaid"
                                  : "codPending",
                              )}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        {order.sellerGroups.length > 0 &&
                          order.sellerGroups.every(
                            (group) => group.status === "pending",
                          ) && (
                            <Button
                              type="button"
                              variant="destructive"
                              disabled={cancelOrderMutation.isPending}
                              onClick={() => setCancelOrderId(order._id)}
                            >
                              {t("cancelOrder")}
                            </Button>
                          )}

                        <Button
                          type="button"
                          variant="outline"
                          onClick={() => toggleOrder(order.orderNumber)}
                          aria-expanded={isExpanded}
                          className="gap-2"
                        >
                          {isExpanded ? t("hideDetails") : t("viewDetails")}

                          {isExpanded ? (
                            <ChevronUp className="h-4 w-4" />
                          ) : (
                            <ChevronDown className="h-4 w-4" />
                          )}
                        </Button>
                      </div>
                    </div>
                  </div>

                  {/* Expandable order details */}
                  {isExpanded && (
                    <div className="border-t border-border/60 bg-secondary/60 p-5 sm:p-6">
                      {isOrderLoading ? (
                        <div className="flex items-center justify-center py-8">
                          <Loader2 className="h-6 w-6 animate-spin text-primary" />
                        </div>
                      ) : isOrderError ? (
                        <div className="py-4 text-center">
                          <p className="text-sm text-destructive">
                            {t("detailsError")}
                          </p>

                          <Button
                            variant="outline"
                            size="sm"
                            className="mt-3"
                            onClick={() => refetchOrder()}
                          >
                            {t("retry")}
                          </Button>
                        </div>
                      ) : detailedOrder ? (
                        <div className="space-y-6">
                          {/* Products grouped by seller */}
                          <div>
                            <h3 className="mb-4 font-semibold">
                              {t("orderedItems")}
                            </h3>

                            <div className="space-y-5">
                              {detailedOrder.sellerGroups.map(
                                (group, groupIndex) => (
                                  <div
                                    key={`${group.sellerName}-${groupIndex}`}
                                    className="rounded-2xl border border-border bg-white p-4"
                                  >
                                    <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                                      <h4 className="font-medium">
                                        {group.sellerName}
                                      </h4>

                                      <span
                                        className={`rounded-full px-2.5 py-1 text-xs font-medium ${statusColor(
                                          group.status,
                                        )}`}
                                      >
                                        {t(`status.${group.status}`)}
                                      </span>
                                    </div>

                                    <div className="space-y-3">
                                      {group.items?.map((item, itemIndex) => (
                                        <div key={`${item.sku}-${itemIndex}`}>
                                          <div className="flex gap-3">
                                            {item.image ? (
                                              <Image
                                                src={item.image}
                                                alt={orderItemName(
                                                  item,
                                                  locale,
                                                )}
                                                width={64}
                                                height={64}
                                                className="h-16 w-16 rounded-xl border border-border object-cover"
                                              />
                                            ) : (
                                              <div className="flex h-16 w-16 items-center justify-center rounded-xl bg-muted">
                                                <Package className="h-6 w-6 text-muted-foreground" />
                                              </div>
                                            )}

                                            <div className="min-w-0 flex-1">
                                              <p className="text-sm font-medium">
                                                {orderItemName(item, locale)}
                                              </p>

                                              {Object.entries(
                                                item.attributes ?? {},
                                              ).map(([key, value]) => (
                                                <p
                                                  key={key}
                                                  className="text-xs text-muted-foreground"
                                                >
                                                  {key}: {value}
                                                </p>
                                              ))}

                                              <p className="mt-1 text-xs text-muted-foreground">
                                                {formatPrice(
                                                  item.unitPrice,
                                                  locale,
                                                )}{" "}
                                                × {item.quantity}
                                              </p>
                                            </div>

                                            <p className="shrink-0 text-sm font-semibold">
                                              {formatPrice(
                                                item.lineTotal,
                                                locale,
                                              )}
                                            </p>
                                          </div>

                                          {/* Delivered: the customer may rate it. Under the whole row (not in the
                                            narrow text column), aligned with the product name. */}
                                          {group.status === "delivered" &&
                                            item.product && (
                                              <Link
                                                href={`${productPath({
                                                  _id: item.product,
                                                  name: item.name,
                                                })}#reviews`}
                                                className="ms-[4.75rem] mt-2 inline-flex w-fit items-center gap-1 whitespace-nowrap rounded-full bg-peach px-3 py-1 text-xs font-semibold text-primary transition-colors hover:bg-primary hover:text-white"
                                              >
                                                <Star
                                                  className="h-3.5 w-3.5 shrink-0"
                                                  aria-hidden="true"
                                                />
                                                {t("rateProduct")}
                                              </Link>
                                            )}
                                        </div>
                                      ))}
                                    </div>

                                    <div className="mt-3 border-t border-border pt-3 text-right text-sm font-semibold">
                                      {t("sellerSubtotal")}:{" "}
                                      {formatPrice(group.subtotal, locale)}
                                    </div>
                                    {group.ownDelivery &&
                                      group.status !== "cancelled" && (
                                        <div className="mt-1 text-right text-xs text-muted-foreground">
                                          {t("deliveredBySeller")}:{" "}
                                          {formatPrice(
                                            group.deliveryFee ?? 0,
                                            locale,
                                          )}
                                        </div>
                                      )}
                                  </div>
                                ),
                              )}
                            </div>
                          </div>

                          {/* Delivery information */}
                          {detailedOrder.delivery && (
                            <div>
                              <h3 className="mb-3 font-semibold">
                                {t("deliveryInfo")}
                              </h3>

                              <div className="space-y-2 rounded-2xl border border-border bg-white p-4 text-sm">
                                <p className="flex items-center gap-2">
                                  <User className="h-4 w-4 text-muted-foreground" />
                                  {detailedOrder.delivery.fullName}
                                </p>

                                <p className="flex items-center gap-2">
                                  <Phone className="h-4 w-4 text-muted-foreground" />
                                  {detailedOrder.delivery.phone}
                                </p>

                                <p className="flex items-center gap-2">
                                  <MapPin className="h-4 w-4 text-muted-foreground" />

                                  {locale === "ar"
                                    ? detailedOrder.delivery.wilayaNameAr
                                    : detailedOrder.delivery.wilayaNameFr}
                                  {" - "}
                                  {locale === "ar"
                                    ? detailedOrder.delivery.communeNameAr
                                    : detailedOrder.delivery.communeNameFr}
                                </p>

                                <p className="flex items-center gap-2">
                                  <Truck className="h-4 w-4 text-muted-foreground" />

                                  {t(
                                    detailedOrder.delivery.type === "home"
                                      ? "homeDelivery"
                                      : "officeDelivery",
                                  )}
                                </p>

                                {detailedOrder.delivery.address && (
                                  <p>
                                    {t("address")}:{" "}
                                    {detailedOrder.delivery.address}
                                  </p>
                                )}

                                {detailedOrder.delivery.note && (
                                  <p>
                                    {t("deliveryNote")}:{" "}
                                    {detailedOrder.delivery.note}
                                  </p>
                                )}
                              </div>
                            </div>
                          )}

                          {/* Checkout totals */}
                          <div className="rounded-2xl border border-border bg-white p-4">
                            {detailedOrder.status === "cancelled" ? (
                              // The API zeroes every total of a fully cancelled order
                              <div className="flex justify-between text-sm font-bold">
                                <span>{t("total")}</span>
                                <span className="text-muted-foreground">
                                  {t("status.cancelled")}
                                </span>
                              </div>
                            ) : (
                              <div className="space-y-2 text-sm">
                                <div className="flex justify-between">
                                  <span className="text-muted-foreground">
                                    {t("subtotal")}
                                  </span>

                                  <span>
                                    {formatPrice(
                                      detailedOrder.subtotal,
                                      locale,
                                    )}
                                  </span>
                                </div>

                                <div className="flex justify-between">
                                  <span className="text-muted-foreground">
                                    {t("deliveryFee")}
                                  </span>

                                  <span>
                                    {formatPrice(
                                      detailedOrder.deliveryFee,
                                      locale,
                                    )}
                                  </span>
                                </div>

                                <div className="flex justify-between border-t border-border pt-3 font-bold">
                                  <span>{t("total")}</span>

                                  <span>
                                    {formatPrice(detailedOrder.total, locale)}
                                  </span>
                                </div>
                              </div>
                            )}
                          </div>
                        </div>
                      ) : null}
                    </div>
                  )}
                </div>
              );
            })}

            {/* Pagination — same style as Products */}
            {pagination && pagination.totalPages > 1 && (
              <nav
                aria-label={t("pagination")}
                className="flex items-center justify-center gap-2 mt-10 md:mt-12"
              >
                <Button
                  variant="outline"
                  size="icon"
                  aria-label={t("previousPage")}
                  onClick={() => handlePageChange(currentPage - 1)}
                  disabled={currentPage === 1 || isFetching}
                  className="h-10 w-10 rounded-full"
                >
                  <ChevronRight className="h-5 w-5 ltr:rotate-180" />
                </Button>

                {/* Mobile: compact page counter */}
                <span className="sm:hidden min-w-[72px] text-center text-sm font-semibold text-foreground">
                  {currentPage} / {pagination.totalPages}
                </span>

                {/* Desktop: numbered pages */}
                <div className="hidden sm:flex items-center gap-1">
                  {pageList.map((page, idx) =>
                    page === "dots" ? (
                      <span
                        key={`dots-${idx}`}
                        className="px-2 text-muted-foreground"
                      >
                        …
                      </span>
                    ) : (
                      <Button
                        key={page}
                        variant={currentPage === page ? "default" : "ghost"}
                        aria-current={currentPage === page ? "page" : undefined}
                        onClick={() => handlePageChange(page)}
                        disabled={isFetching}
                        className={`h-10 w-10 rounded-full font-semibold ${
                          currentPage === page ? "bg-primary text-white" : ""
                        }`}
                      >
                        {page}
                      </Button>
                    ),
                  )}
                </div>

                <Button
                  variant="outline"
                  size="icon"
                  aria-label={t("nextPage")}
                  onClick={() => handlePageChange(currentPage + 1)}
                  disabled={currentPage === pagination.totalPages || isFetching}
                  className="h-10 w-10 rounded-full"
                >
                  <ChevronLeft className="h-5 w-5 ltr:rotate-180" />
                </Button>
              </nav>
            )}
          </div>
        </Reveal>
      )}
    </div>
  );
}

export default function OrdersPage() {
  return (
    <AuthGuard allowedRoles={["customer"]}>
      <OrdersContent />
    </AuthGuard>
  );
}
