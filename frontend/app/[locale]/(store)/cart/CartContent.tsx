"use client";

import { useEffect, useMemo, useState } from "react";
import Image from "next/image";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useLocale, useTranslations } from "next-intl";
import { toast } from "sonner";
import {
  AlertTriangle,
  Loader2,
  Minus,
  PackageX,
  Plus,
  ShoppingCart,
  Store,
  Trash2,
} from "lucide-react";
import { Link } from "@/i18n/navigation";
import { Button, buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import ConfirmDialog from "@/components/shared/ConfirmDialog";
import PriceTag from "@/components/shared/PriceTag";
import { useHydrated } from "@/hooks/use-hydrated";
import {
  cartKey,
  fetchCartCheck,
  LOW_STOCK_NOTICE,
  MAX_LINE_QUANTITY,
  type CartCheckLine,
  type CartItem,
} from "@/lib/cart";
import { formatPrice } from "@/lib/format";
import { productPath } from "@/lib/product-url";
import { productName } from "@/lib/product-name";
import { sellerPath } from "@/lib/seller-url";
import { cn } from "@/lib/utils";
import { useCartStore } from "@/store/cartStore";
import Reveal from "@/components/shared/Reveal";

const CONTAINER = "container mx-auto px-4 md:px-6 py-6 md:py-12";

// ---------------------------------------------------------------------------
// Placeholders
// ---------------------------------------------------------------------------
function RowSkeleton() {
  return (
    <li
      aria-hidden="true"
      className="flex gap-3 rounded-[22px] bg-white p-3 shadow-card ring-1 ring-black/[0.04] sm:gap-4 sm:p-4"
    >
      <Skeleton className="h-24 w-24 shrink-0 rounded-2xl sm:h-28 sm:w-28" />
      <div className="flex flex-1 flex-col gap-3">
        <Skeleton className="h-5 w-3/4" />
        <Skeleton className="h-4 w-1/3" />
        <Skeleton className="mt-auto h-9 w-1/2" />
      </div>
    </li>
  );
}

function CartSkeleton({ rows = 2 }: { rows?: number }) {
  return (
    <div className={CONTAINER}>
      <Skeleton className="mb-6 h-9 w-48" />
      <ul className="flex flex-col gap-3">
        {Array.from({ length: rows }, (_, index) => (
          <RowSkeleton key={index} />
        ))}
      </ul>
    </div>
  );
}

function EmptyCart() {
  const t = useTranslations("Cart");

  return (
    <div className="anim-up container mx-auto flex flex-col items-center justify-center px-4 py-16 text-center sm:py-24">
      <span className="mb-6 flex h-24 w-24 items-center justify-center rounded-full bg-peach text-primary sm:h-28 sm:w-28">
        <ShoppingCart aria-hidden="true" className="h-11 w-11 sm:h-12 sm:w-12" strokeWidth={1.6} />
      </span>
      <h1 className="mb-2 text-2xl font-bold sm:text-3xl">{t("emptyTitle")}</h1>
      <p className="mb-8 max-w-md text-sm text-muted-foreground sm:text-base">
        {t("emptyDescription")}
      </p>
      <Link
        href="/products"
        className={buttonVariants({
          className:
            "h-11 rounded-full bg-primary px-6 text-white shadow-flame hover:bg-primary/90 active:scale-95",
        })}
      >
        {t("continueShopping")}
      </Link>
    </div>
  );
}

// ---------------------------------------------------------------------------
// One line of the cart
// ---------------------------------------------------------------------------
function CartRow({
  item,
  line,
  locale,
}: {
  item: CartItem;
  // undefined = the server has not answered for this line yet
  line: CartCheckLine | undefined;
  locale: string;
}) {
  const t = useTranslations("Cart");
  const setQuantity = useCartStore((state) => state.setQuantity);
  const removeItem = useCartStore((state) => state.removeItem);

  if (!line) return <RowSkeleton />;

  const remove = () => removeItem(item.productId, item.sku);
  const removeButton = (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      onClick={remove}
      aria-label={t("remove")}
      className="shrink-0 text-muted-foreground hover:text-destructive"
    >
      <Trash2 className="h-4 w-4" />
    </Button>
  );

  // The product (or this variant) does not exist anymore
  if (line.status === "removed") {
    return (
      <li className="flex items-center gap-3 rounded-[22px] border border-dashed border-border bg-secondary/60 p-3 sm:gap-4 sm:p-4">
        <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl bg-secondary sm:h-20 sm:w-20">
          <PackageX
            aria-hidden="true"
            className="h-7 w-7 text-muted-foreground"
          />
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-foreground sm:text-base">
            {t("removedTitle")}
          </p>
          <p className="text-xs text-muted-foreground sm:text-sm">
            {t("removedDescription")}
          </p>
        </div>
        {removeButton}
      </li>
    );
  }

  const soldOut = line.status === "out_of_stock";
  const maxQuantity = Math.min(line.stock, MAX_LINE_QUANTITY);
  // Never show more than what is really available
  const quantity = soldOut
    ? item.quantity
    : Math.min(item.quantity, maxQuantity);
  const href = productPath({ _id: line.productId, name: line.name });
  const details = Object.entries(line.attributes)
    .map(([name, value]) => `${name}: ${value}`)
    .join(" · ");

  return (
    <li
      className={cn(
        "flex gap-3 rounded-[22px] bg-white p-3 shadow-card ring-1 ring-black/[0.04] sm:gap-4 sm:p-4",
        soldOut && "bg-secondary/60 shadow-none"
      )}
    >
      <Link
        href={href}
        tabIndex={-1}
        aria-hidden="true"
        className="relative block h-24 w-24 shrink-0 overflow-hidden rounded-2xl bg-secondary sm:h-28 sm:w-28"
      >
        {line.image ? (
          <Image
            src={line.image}
            alt=""
            fill
            sizes="112px"
            className={cn("object-cover", soldOut && "opacity-50")}
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center">
            <PackageX className="h-8 w-8 text-muted-foreground" />
          </div>
        )}
      </Link>

      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        <div className="flex items-start justify-between gap-2">
          <Link href={href} className="min-w-0">
            <h2 className="line-clamp-2 text-sm font-semibold leading-snug text-foreground transition-colors hover:text-primary sm:text-base">
              {productName(line, locale)}
            </h2>
          </Link>
          {removeButton}
        </div>

        {details && (
          <p className="text-xs text-muted-foreground sm:text-sm">{details}</p>
        )}

        <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <Store aria-hidden="true" className="h-3.5 w-3.5" />
          <Link
            href={sellerPath(line.seller)}
            className="truncate hover:text-primary hover:underline"
          >
            {line.seller.name}
          </Link>
        </p>

        {soldOut ? (
          <div className="mt-auto pt-1">
            <p className="inline-flex items-center rounded-full bg-destructive/10 px-2.5 py-1 text-xs font-bold text-destructive">
              {t("soldOut")}
            </p>
            <p className="mt-1 text-xs text-muted-foreground sm:text-sm">
              {t("soldOutDescription")}
            </p>
          </div>
        ) : (
          <div className="mt-auto flex flex-wrap items-end justify-between gap-x-4 gap-y-2 pt-1">
            <div className="flex flex-col gap-1.5">
              <div className="flex h-9 w-28 items-center overflow-hidden rounded-full bg-secondary">
                <button
                  type="button"
                  onClick={() =>
                    setQuantity(item.productId, item.sku, quantity - 1)
                  }
                  disabled={quantity <= 1}
                  aria-label={t("decreaseQty")}
                  className="flex h-full flex-1 items-center justify-center transition-colors hover:bg-peach hover:text-primary disabled:opacity-40 disabled:hover:bg-transparent"
                >
                  <Minus className="h-4 w-4" />
                </button>
                <span
                  aria-live="polite"
                  className="w-8 text-center text-sm font-semibold tabular-nums"
                >
                  {quantity}
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setQuantity(item.productId, item.sku, quantity + 1)
                  }
                  disabled={quantity >= maxQuantity}
                  aria-label={t("increaseQty")}
                  className="flex h-full flex-1 items-center justify-center transition-colors hover:bg-peach hover:text-primary disabled:opacity-40 disabled:hover:bg-transparent"
                >
                  <Plus className="h-4 w-4" />
                </button>
              </div>
              {line.stock <= LOW_STOCK_NOTICE && (
                <p className="text-xs font-medium text-accent">
                  {t("onlyLeft", { count: line.stock })}
                </p>
              )}
            </div>

            <div className="flex flex-col items-end gap-0.5">
              <PriceTag
                price={line.originalPrice}
                salePrice={line.unitPrice}
                locale={locale}
                hideBadge
              />
              {quantity > 1 && (
                <p className="text-xs text-muted-foreground tabular-nums">
                  {t("lineTotal", {
                    total: formatPrice(line.unitPrice * quantity, locale),
                  })}
                </p>
              )}
            </div>
          </div>
        )}
      </div>
    </li>
  );
}

// ---------------------------------------------------------------------------
// The cart with its lines (only mounted when the cart is not empty)
// ---------------------------------------------------------------------------
function CartLines({ items }: { items: CartItem[] }) {
  const t = useTranslations("Cart");
  const locale = useLocale();
  const setQuantity = useCartStore((state) => state.setQuantity);
  const removeItems = useCartStore((state) => state.removeItems);
  const clear = useCartStore((state) => state.clear);
  const [confirmClear, setConfirmClear] = useState(false);

  // The server only needs WHICH items to look up. Changing a quantity must not
  // ask it again, so the quantities are not part of the query key.
  const lookupKey = items
    .map((item) => cartKey(item.productId, item.sku))
    .sort()
    .join(",");

  const { data, isError, isFetching, refetch } = useQuery({
    queryKey: ["cart-check", lookupKey],
    queryFn: () =>
      fetchCartCheck(items.map(({ productId, sku }) => ({ productId, sku }))),
    // A price or a stock can change at any time: always ask again when the
    // page opens and when the buyer comes back to the tab
    staleTime: 0,
    gcTime: 0,
    refetchOnMount: "always",
    refetchOnWindowFocus: true,
    retry: 1,
    // Removing a line keeps showing the others while the server answers again
    placeholderData: keepPreviousData,
  });

  const lineByKey = useMemo(
    () =>
      new Map(
        (data ?? []).map((line) => [cartKey(line.productId, line.sku), line])
      ),
    [data]
  );

  const rows = useMemo(
    () =>
      items.map((item) => ({
        item,
        line: lineByKey.get(cartKey(item.productId, item.sku)),
      })),
    [items, lineByKey]
  );

  // Someone bought the stock since this item was added: bring the quantity
  // down to what is left (once it matches, this does nothing more)
  useEffect(() => {
    for (const { item, line } of rows) {
      if (line && line.status === "ok" && item.quantity > line.stock) {
        setQuantity(item.productId, item.sku, line.stock);
        toast.info(
          t("quantityAdjusted", {
            name: productName(line, locale),
            stock: line.stock,
          }),
          { id: `cart-adjusted-${cartKey(item.productId, item.sku)}` }
        );
      }
    }
  }, [rows, setQuantity, t, locale]);

  const unavailable = rows.filter(
    ({ line }) => line !== undefined && line.status !== "ok"
  );

  // Only what can really be bought counts: this is a preview, the server
  // computes the final amounts again when the order is placed
  let units = 0;
  let subtotal = 0;
  for (const { item, line } of rows) {
    if (line && line.status === "ok") {
      const quantity = Math.min(item.quantity, line.stock);
      units += quantity;
      subtotal += line.unitPrice * quantity;
    }
  }

  const removeUnavailable = () =>
    removeItems(
      unavailable.map(({ item }) => ({
        productId: item.productId,
        sku: item.sku,
      }))
    );

  // The first answer failed: nothing to show yet
  if (isError && !data) {
    return (
      <Reveal>
        <div className="container mx-auto flex flex-col items-center justify-center px-4 py-16 text-center sm:py-24">
          <span className="mb-6 flex h-24 w-24 items-center justify-center rounded-full bg-destructive/10 text-destructive">
            <AlertTriangle aria-hidden="true" className="h-11 w-11" strokeWidth={1.6} />
          </span>
          <h1 className="mb-2 text-2xl font-bold sm:text-3xl">
            {t("loadErrorTitle")}
          </h1>
          <p className="mb-8 max-w-md text-sm text-muted-foreground sm:text-base">
            {t("loadErrorDescription")}
          </p>
          <Button
            type="button"
            onClick={() => refetch()}
            disabled={isFetching}
            className="h-11 rounded-full bg-primary px-6 text-white shadow-flame hover:bg-primary/90"
          >
            {isFetching && <Loader2 className="h-4 w-4 animate-spin" />}
            {t("retry")}
          </Button>
        </div>
      </Reveal>
    );
  }

  return (
    <div className={CONTAINER}>
      <div className="anim-up mb-6 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-3xl font-bold sm:text-4xl">{t("title")}</h1>
        <Button
          type="button"
          variant="ghost"
          onClick={() => setConfirmClear(true)}
          className="h-9 rounded-full text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
        >
          <Trash2 className="h-4 w-4" />
          {t("clear")}
        </Button>
      </div>

      <Reveal delay={80}>
        <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1fr)_22rem] lg:gap-8">
          <div className="flex flex-col gap-3">
            {unavailable.length > 0 && (
              <div
                role="status"
                className="flex flex-wrap items-center justify-between gap-3 rounded-[22px] bg-amber/15 px-4 py-3 ring-1 ring-amber/40"
              >
                <p className="flex items-center gap-2 text-sm font-medium text-foreground">
                  <AlertTriangle
                    aria-hidden="true"
                    className="h-4 w-4 shrink-0 text-amber"
                  />
                  {t("unavailableBanner")}
                </p>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={removeUnavailable}
                >
                  {t("removeUnavailable")}
                </Button>
              </div>
            )}

            <ul className="flex flex-col gap-3">
              {rows.map(({ item, line }) => (
                <CartRow
                  key={cartKey(item.productId, item.sku)}
                  item={item}
                  line={line}
                  locale={locale}
                />
              ))}
            </ul>
          </div>

          <aside className="flex flex-col gap-4 rounded-[26px] bg-white p-5 shadow-lift ring-1 ring-black/[0.04] sm:p-6 lg:sticky lg:top-28">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-xl font-bold">{t("summary")}</h2>
              {isFetching && (
                <Loader2
                  aria-label={t("updating")}
                  className="h-4 w-4 animate-spin text-muted-foreground"
                />
              )}
            </div>

            {data === undefined ? (
              <Skeleton aria-hidden="true" className="h-5 w-full" />
            ) : (
              <dl className="flex flex-col gap-2 text-sm">
                <div className="flex items-center justify-between gap-2">
                  <dt className="text-muted-foreground">
                    {t("subtotal")} ({t("itemsCount", { count: units })})
                  </dt>
                  <dd className="font-semibold tabular-nums">
                    {formatPrice(subtotal, locale)}
                  </dd>
                </div>
              </dl>
            )}

            {isError && (
              <div
                role="alert"
                className="flex flex-col items-start gap-2 rounded-2xl bg-destructive/10 p-3 text-sm text-destructive"
              >
                <p>{t("refreshError")}</p>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => refetch()}
                  disabled={isFetching}
                >
                  {t("retry")}
                </Button>
              </div>
            )}

            <p className="text-xs text-muted-foreground">{t("summaryNote")}</p>

            <Link
              href="/checkout"
              aria-disabled={
                isFetching || units === 0 || unavailable.length > 0
              }
              className={buttonVariants({
                className:
                  "h-12 w-full rounded-full bg-primary text-base font-bold text-white shadow-flame hover:bg-primary/90 active:scale-[0.98]",
              })}
              onClick={(event) => {
                if (isFetching || units === 0 || unavailable.length > 0) {
                  event.preventDefault();
                }
              }}
            >
              {t("checkout")}
            </Link>

            <Link
              href="/products"
              className="text-center text-sm font-medium text-primary hover:underline"
            >
              {t("continueShopping")}
            </Link>
          </aside>
        </div>
      </Reveal>
      <ConfirmDialog
        open={confirmClear}
        onOpenChange={setConfirmClear}
        title={t("clearTitle")}
        description={t("clearDescription")}
        confirmText={t("clear")}
        cancelText={t("cancel")}
        onConfirm={() => {
          clear();
          setConfirmClear(false);
        }}
      />
    </div>
  );
}

// ---------------------------------------------------------------------------
// Page content
// ---------------------------------------------------------------------------
export default function CartContent() {
  const hydrated = useHydrated();
  const items = useCartStore((state) => state.items);

  // The cart is in the browser: wait for it, so the first render matches the server
  if (!hydrated) return <CartSkeleton />;
  if (items.length === 0) return <EmptyCart />;

  return <CartLines items={items} />;
}
