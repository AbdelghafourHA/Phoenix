"use client";

import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useLocale, useTranslations } from "next-intl";
import { Loader2, PackageCheck, ShoppingBag } from "lucide-react";
import { toast } from "sonner";
import Reveal from "@/components/shared/Reveal";
import AuthGuard from "@/components/dashboard/AuthGuard";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Link, useRouter } from "@/i18n/navigation";
import { apiClient } from "@/lib/api-client";
import { formatPrice } from "@/lib/format";
import { cartKey, fetchCartCheck } from "@/lib/cart";
import { useCartStore } from "@/store/cartStore";
import { useAuthStore } from "@/store/authStore";
import { useHydrated } from "@/hooks/use-hydrated";

type Wilaya = {
  wilayaCode: number;
  nameFr: string;
  nameAr: string;
  officePrice: number;
  homePrice: number;
};

type Commune = {
  id: number;
  nameFr: string;
  nameAr: string;
};

type CheckoutValues = {
  fullName: string;
  phone: string;
  wilayaCode: string;
  communeId: string;
  type: "office" | "home";
  address: string;
  note: string;
};

function CheckoutContent() {
  const t = useTranslations("Checkout");
  const locale = useLocale();
  const router = useRouter();

  const hydrated = useHydrated();
  const items = useCartStore((state) => state.items);
  const removePurchasedItems = useCartStore(
    (state) => state.removePurchasedItems
  );
  const user = useAuthStore((state) => state.user);

  const [values, setValues] = useState<CheckoutValues>({
    fullName: user?.name ?? "",
    phone: "",
    wilayaCode: "",
    communeId: "",
    type: "office",
    address: "",
    note: "",
  });

  const [submitting, setSubmitting] = useState(false);
  const [orderNumber, setOrderNumber] = useState<string | null>(null);

  const [orderTotal, setOrderTotal] = useState<number | null>(null);
  const customerId = user?.id ?? "customer";

  const [checkoutKeyState, setCheckoutKeyState] = useState<{
    ownerId: string;
    key: string;
  } | null>(null);

  const checkoutStorageKey = `checkout-key:${customerId}`;

  // Never use a key belonging to another account.
  const checkoutKey =
    checkoutKeyState?.ownerId === customerId ? checkoutKeyState.key : "";
  // Keep the same key until its outcome is known. If a POST response is lost,
  // this lets recovery find the committed order even if the cart changed in
  // another tab; recovered purchased quantities are subtracted safely.
  const cartSignature = useMemo(
    () =>
      JSON.stringify(
        items
          .map((item) => [cartKey(item.productId, item.sku), item.quantity])
          .sort()
      ),
    [items]
  );

  useEffect(() => {
    if (!hydrated || orderNumber || submitting) return;
    if (checkoutKeyState?.ownerId === customerId && checkoutKeyState.key) {
      return;
    }

    let key: string | null = null;

    try {
      const saved = JSON.parse(
        localStorage.getItem(checkoutStorageKey) ?? "null"
      );

      // Keep an existing key even if the cart changed. If its order was
      // committed but the response was lost, recovery must find that order
      // and subtract the quantities it actually purchased.
      if (typeof saved?.key === "string") {
        key = saved.key;
      }
    } catch {
      // Old format or corrupted value: a new key is created below
      key = null;
    }

    if (!key) {
      key = crypto.randomUUID();
      localStorage.setItem(
        checkoutStorageKey,
        JSON.stringify({ key, cart: cartSignature })
      );
    }

    setCheckoutKeyState({
      ownerId: customerId,
      key,
    });
  }, [
    hydrated,
    orderNumber,
    submitting,
    customerId,
    checkoutStorageKey,
    cartSignature,
    checkoutKeyState,
  ]);

  // Share the idempotency key across tabs for this customer. Otherwise two
  // tabs can create different keys and submit the same cart as two orders.
  useEffect(() => {
    const handleCheckoutKeyStorage = (event: StorageEvent) => {
      if (event.key !== checkoutStorageKey || orderNumber || submitting) return;

      let saved: { key?: string; cart?: string } | null = null;
      try {
        saved = JSON.parse(localStorage.getItem(checkoutStorageKey) ?? "null");
      } catch {
        saved = null;
      }

      if (typeof saved?.key === "string") {
        setCheckoutKeyState({ ownerId: customerId, key: saved.key });
        return;
      }

      // Another tab completed and removed the previous key. Let the key
      // initializer create a new one after the cart's storage update is read.
      setCheckoutKeyState(null);
    };

    window.addEventListener("storage", handleCheckoutKeyStorage);
    return () =>
      window.removeEventListener("storage", handleCheckoutKeyStorage);
  }, [checkoutStorageKey, customerId, orderNumber, submitting, cartSignature]);

  useEffect(() => {
    if (!user?.name) return;

    setValues((current) => ({
      ...current,
      fullName: current.fullName.trim() ? current.fullName : user.name,
    }));
  }, [user?.name]);

  const recoveryQuery = useQuery({
    queryKey: ["checkout-recovery", checkoutKey],
    queryFn: () => apiClient(`/orders/checkout/${checkoutKey}`),
    enabled: hydrated && !!checkoutKey && !orderNumber,
    retry: 1,
    staleTime: 0,
  });

  useEffect(() => {
    const recovered = recoveryQuery.data?.data?.order;

    if (!recovered?.orderNumber || orderNumber) return;

    // This query is authenticated and scoped to the current customer. The cart
    // may have changed in another tab; subtract only quantities recorded in
    // the recovered order instead of clearing the whole cart.
    const purchasedItems = Array.isArray(recovered.items)
      ? recovered.items
      : [];

    // Do not clear the cart if the recovery response lacks line details.
    if (purchasedItems.length === 0) return;

    removePurchasedItems(purchasedItems);

    // Never remove a newer key another tab may already have created.
    try {
      const saved = JSON.parse(
        localStorage.getItem(checkoutStorageKey) ?? "null"
      );
      if (saved?.key === checkoutKey) {
        localStorage.removeItem(checkoutStorageKey);
      }
    } catch {
      // Leave an unrecognized value untouched.
    }

    setOrderTotal(recovered.total);
    setOrderNumber(recovered.orderNumber);

    toast.success(t("success"));
  }, [
    recoveryQuery.data,
    removePurchasedItems,
    checkoutStorageKey,
    checkoutKey,
    orderNumber,
    t,
  ]);

  const lookupKey = useMemo(
    () =>
      items
        .map((item) => cartKey(item.productId, item.sku))
        .sort()
        .join(","),
    [items]
  );

  // Current product prices and availability.
  const cartQuery = useQuery({
    queryKey: ["checkout-cart", lookupKey],
    queryFn: () =>
      fetchCartCheck(items.map(({ productId, sku }) => ({ productId, sku }))),
    enabled: hydrated && items.length > 0 && !orderNumber,
    staleTime: 0,
    retry: 1,
  });

  // Only delivery areas activated by the super-admin.
  const wilayasQuery = useQuery({
    queryKey: ["checkout-wilayas"],
    queryFn: async () => {
      const response = await apiClient("/shipping/wilayas");
      return response.data.wilayas as Wilaya[];
    },
    enabled: hydrated && !orderNumber,
    staleTime: 0,
  });

  const selectedWilaya = wilayasQuery.data?.find(
    (wilaya) => wilaya.wilayaCode === Number(values.wilayaCode)
  );

  // Communes belonging to the selected wilaya.
  const communesQuery = useQuery({
    queryKey: ["checkout-communes", values.wilayaCode],
    queryFn: async () => {
      const response = await apiClient(
        `/shipping/wilayas/${values.wilayaCode}/communes`
      );
      return response.data.communes as Commune[];
    },
    enabled: !!values.wilayaCode && !orderNumber,
    staleTime: 0,
  });

  const lines = cartQuery.data ?? [];

  const lineByKey = new Map(
    lines.map((line) => [cartKey(line.productId, line.sku), line])
  );

  const unavailable = items.filter((item) => {
    const line = lineByKey.get(cartKey(item.productId, item.sku));
    return !line || line.status !== "ok" || item.quantity > line.stock;
  });

  const validItems = items.filter((item) => {
    const line = lineByKey.get(cartKey(item.productId, item.sku));
    return line?.status === "ok" && item.quantity <= line.stock;
  });

  const subtotal = validItems.reduce((sum, item) => {
    const line = lineByKey.get(cartKey(item.productId, item.sku));
    return sum + (line?.status === "ok" ? line.unitPrice * item.quantity : 0);
  }, 0);

  const deliveryFee =
    selectedWilaya && values.type === "home"
      ? selectedWilaya.homePrice
      : selectedWilaya?.officePrice ?? 0;

  const estimatedTotal = subtotal + deliveryFee;

  const update = <K extends keyof CheckoutValues>(
    key: K,
    value: CheckoutValues[K]
  ) => {
    setValues((current) => ({ ...current, [key]: value }));
  };

  const submitOrder = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    if (submitting) return;

    if (
      !checkoutKey ||
      recoveryQuery.isFetching ||
      cartQuery.isFetching ||
      wilayasQuery.isFetching ||
      communesQuery.isFetching
    ) {
      toast.error(t("waitForData"));
      return;
    }

    if (!items.length) {
      toast.error(t("emptyCart"));
      return;
    }

    if (cartQuery.isFetching || wilayasQuery.isFetching) {
      toast.error(t("waitForData"));
      return;
    }

    if (cartQuery.isError || wilayasQuery.isError) {
      toast.error(t("loadError"));
      return;
    }

    if (unavailable.length > 0 || validItems.length !== items.length) {
      toast.error(t("unavailable"));
      return;
    }

    if (!values.fullName.trim() || !values.phone.trim()) {
      toast.error(t("requiredFields"));
      return;
    }

    if (!selectedWilaya || !values.communeId) {
      toast.error(t("selectLocation"));
      return;
    }

    if (values.type === "home" && values.address.trim().length < 5) {
      toast.error(t("addressRequired"));
      return;
    }

    // Freeze exactly what this request is purchasing. The cart may change in
    // another tab while the network request is running.
    const submittedItems = items.map((item) => ({ ...item }));
    const submittedCheckoutKey = checkoutKey;

    setSubmitting(true);

    try {
      const response = await apiClient("/orders", {
        method: "POST",
        body: JSON.stringify({
          checkoutKey: submittedCheckoutKey,
          expectedDeliveryFee: deliveryFee,

          items: submittedItems.map((item) => {
            const checkedLine = lineByKey.get(
              cartKey(item.productId, item.sku)
            );

            return {
              productId: item.productId,
              sku: item.sku,
              quantity: item.quantity,
              expectedUnitPrice:
                checkedLine?.status === "ok" ? checkedLine.unitPrice : -1,
            };
          }),

          delivery: {
            fullName: values.fullName.trim(),
            phone: values.phone.trim(),
            wilayaCode: Number(values.wilayaCode),
            communeId: Number(values.communeId),
            type: values.type,
            address: values.type === "home" ? values.address.trim() : "",
            note: values.note.trim(),
          },

          paymentMethod: "cod",
        }),
      });

      const createdOrderNumber = response.data.orderNumber;

      if (!createdOrderNumber) {
        throw new Error(t("orderNumberError"));
      }

      removePurchasedItems(submittedItems);

      // Do not delete a newer key created after another tab changed the cart.
      try {
        const saved = JSON.parse(
          localStorage.getItem(checkoutStorageKey) ?? "null"
        );
        if (saved?.key === submittedCheckoutKey) {
          localStorage.removeItem(checkoutStorageKey);
        }
      } catch {
        // Keep the stored value if it cannot be safely identified.
      }

      setOrderTotal(response.data.order?.total ?? estimatedTotal);

      setOrderNumber(createdOrderNumber);

      toast.success(t("success"));
    } catch (error: any) {
      // 409 with "issues" = the price or the stock of an item changed
      const itemsChanged =
        error.status === 409 &&
        Array.isArray(error.issues) &&
        error.issues.length > 0;

      const checkoutKeyConflict =
        error.status === 409 &&
        String(error.message).includes("checkout key was already used");

      if (checkoutKeyConflict) {
        // The backend has already associated this key with an order.
        // Recover it; never mint a replacement key and risk a second order.
        const recovery = await recoveryQuery.refetch();
        const recoveredOrder = recovery.data?.data?.order;

        if (!recoveredOrder?.orderNumber && recovery.isError) {
          toast.error(t("loadError"));
        } else if (!recoveredOrder?.orderNumber) {
          // An unexpected empty lookup is not permission to create another
          // order. Keep the key so a later retry remains idempotent.
          toast.error(t("orderError"));
        }

        return;
      }

      toast.error(
        itemsChanged ? t("itemsChanged") : error.message || t("orderError")
      );

      if (error.status === 409) {
        await Promise.all([cartQuery.refetch(), wilayasQuery.refetch()]);
        return;
      }

      // Recover only when the request may have reached the server
      // but its response was lost or the server failed unexpectedly.
      const status = Number(error.status ?? 0);

      const uncertainResult =
        status === 0 ||
        status === 500 ||
        status === 502 ||
        status === 503 ||
        status === 504;

      if (uncertainResult) {
        await recoveryQuery.refetch();
      }
    } finally {
      setSubmitting(false);
    }
  };

  if (!hydrated) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  if (orderNumber) {
    return (
      <Reveal>
        <div className="container mx-auto flex min-h-[65vh] max-w-xl flex-col items-center justify-center px-4 py-12 text-center">
          <div className="mb-5 rounded-full bg-green-500/10 p-5 text-green-600">
            <PackageCheck className="h-14 w-14" />
          </div>

          <h1 className="text-2xl font-bold sm:text-3xl">
            {t("successTitle")}
          </h1>

          <p className="mt-3 text-muted-foreground">
            {t("successDescription")}
          </p>

          <div className="mt-6 w-full rounded-xl border border-border bg-card p-5">
            <p className="text-sm text-muted-foreground">{t("orderNumber")}</p>
            <p className="mt-1 text-xl font-bold tracking-wide">
              {orderNumber}
            </p>
            <p className="mt-4 text-sm font-medium">{t("codConfirmation")}</p>
            {orderTotal !== null && (
              <p className="mt-3 text-lg font-bold">
                {formatPrice(orderTotal, locale)}
              </p>
            )}
          </div>

          <div className="mt-6 flex w-full flex-col gap-3 sm:flex-row">
            <Button className="flex-1" onClick={() => router.push("/")}>
              {t("continueShopping")}
            </Button>
            <Button
              variant="outline"
              className="flex-1"
              onClick={() => router.push(`/profile/orders`)}
            >
              {t("viewOrder")}
            </Button>
          </div>
        </div>
      </Reveal>
    );
  }

  if (items.length === 0) {
    return (
      <Reveal>
        <div className="container mx-auto flex min-h-[55vh] flex-col items-center justify-center px-4 text-center">
          <ShoppingBag className="mb-5 h-14 w-14 text-muted-foreground" />
          <h1 className="text-2xl font-bold">{t("emptyTitle")}</h1>
          <p className="mt-2 text-muted-foreground">{t("emptyCart")}</p>
          <Link
            href="/products"
            className="mt-6 inline-flex h-10 items-center justify-center rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground hover:bg-primary/90"
          >
            {t("continueShopping")}
          </Link>
        </div>
      </Reveal>
    );
  }

  if (cartQuery.isError || wilayasQuery.isError) {
    return (
      <Reveal>
        <div className="container mx-auto max-w-xl px-4 py-16 text-center">
          <h1 className="text-xl font-bold">{t("loadError")}</h1>
          <Button
            className="mt-5"
            onClick={() => {
              cartQuery.refetch();
              wilayasQuery.refetch();
            }}
          >
            {t("retry")}
          </Button>
        </div>
      </Reveal>
    );
  }

  const busy =
    submitting ||
    cartQuery.isFetching ||
    wilayasQuery.isFetching ||
    !checkoutKey ||
    recoveryQuery.isFetching ||
    communesQuery.isFetching ||
    communesQuery.isError ||
    unavailable.length > 0 ||
    items.length === 0;

  const nameForLocale = (item: { nameFr: string; nameAr: string }) =>
    locale === "ar" ? item.nameAr : item.nameFr;

  return (
    <div className="container mx-auto px-4 py-8 md:px-6 md:py-12">
      <h1 className="anim-up mb-8 text-2xl font-bold sm:text-3xl">
        {t("title")}
      </h1>

      {unavailable.length > 0 && (
        <Reveal>
          {" "}
          <div className="mb-6 rounded-xl border border-destructive/40 bg-destructive/5 p-4 text-sm text-destructive">
            {t("unavailable")}
          </div>
        </Reveal>
      )}

      <Reveal delay={80}>
        <form
          onSubmit={submitOrder}
          className="grid items-start gap-8 lg:grid-cols-[minmax(0,1fr)_22rem]"
        >
          <div className="space-y-6">
            <section className="rounded-2xl border border-border bg-card p-5 sm:p-6">
              <h2 className="mb-5 text-lg font-bold">
                {t("customerInformation")}
              </h2>

              <div className="space-y-4">
                <label className="block space-y-2 text-sm font-medium">
                  {t("fullName")}
                  <Input
                    required
                    minLength={3}
                    maxLength={80}
                    value={values.fullName}
                    onChange={(e) => update("fullName", e.target.value)}
                    placeholder={t("fullNamePlaceholder")}
                  />
                </label>

                <label className="block space-y-2 text-sm font-medium">
                  {t("phone")}
                  <Input
                    required
                    type="tel"
                    inputMode="tel"
                    autoComplete="tel"
                    maxLength={20}
                    value={values.phone}
                    onChange={(e) => update("phone", e.target.value)}
                    placeholder="0550 00 00 00"
                  />
                </label>
              </div>
            </section>

            <section className="rounded-2xl border border-border bg-card p-5 sm:p-6">
              <h2 className="mb-5 text-lg font-bold">
                {t("deliveryInformation")}
              </h2>

              <div className="space-y-4">
                <label className="block space-y-2 text-sm font-medium">
                  {t("wilaya")}
                  <select
                    required
                    value={values.wilayaCode}
                    onChange={(e) =>
                      setValues((current) => ({
                        ...current,
                        wilayaCode: e.target.value,
                        communeId: "",
                      }))
                    }
                    className="h-10 w-full rounded-lg border border-input bg-background px-3 text-sm"
                  >
                    <option value="">{t("selectWilaya")}</option>
                    {wilayasQuery.data?.map((wilaya) => (
                      <option key={wilaya.wilayaCode} value={wilaya.wilayaCode}>
                        {wilaya.wilayaCode} - {nameForLocale(wilaya)}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="block space-y-2 text-sm font-medium">
                  {t("commune")}
                  <select
                    required
                    disabled={!values.wilayaCode || communesQuery.isLoading}
                    value={values.communeId}
                    onChange={(e) => update("communeId", e.target.value)}
                    className="h-10 w-full rounded-lg border border-input bg-background px-3 text-sm disabled:opacity-50"
                  >
                    <option value="">
                      {communesQuery.isLoading
                        ? t("loading")
                        : t("selectCommune")}
                    </option>
                    {communesQuery.data?.map((commune) => (
                      <option key={commune.id} value={commune.id}>
                        {nameForLocale(commune)}
                      </option>
                    ))}
                  </select>
                </label>

                {communesQuery.isError && (
                  <div className="text-sm text-destructive">
                    <p>{t("communesLoadError")}</p>

                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => communesQuery.refetch()}
                      className="mt-2"
                    >
                      {t("retry")}
                    </Button>
                  </div>
                )}

                <div className="space-y-3">
                  <p className="text-sm font-medium">{t("deliveryType")}</p>

                  <label className="flex cursor-pointer items-center gap-3 rounded-xl border border-border p-4">
                    <input
                      type="radio"
                      name="deliveryType"
                      value="office"
                      checked={values.type === "office"}
                      onChange={() => update("type", "office")}
                    />
                    <span className="flex-1 text-sm font-medium">
                      {t("officeDelivery")}
                    </span>
                    <span className="text-sm font-semibold">
                      {selectedWilaya
                        ? formatPrice(selectedWilaya.officePrice, locale)
                        : "—"}
                    </span>
                  </label>

                  <label className="flex cursor-pointer items-center gap-3 rounded-xl border border-border p-4">
                    <input
                      type="radio"
                      name="deliveryType"
                      value="home"
                      checked={values.type === "home"}
                      onChange={() => update("type", "home")}
                    />
                    <span className="flex-1 text-sm font-medium">
                      {t("homeDelivery")}
                    </span>
                    <span className="text-sm font-semibold">
                      {selectedWilaya
                        ? formatPrice(selectedWilaya.homePrice, locale)
                        : "—"}
                    </span>
                  </label>
                </div>

                {values.type === "home" && (
                  <label className="block space-y-2 text-sm font-medium">
                    {t("address")}
                    <Input
                      required
                      minLength={5}
                      maxLength={200}
                      value={values.address}
                      onChange={(e) => update("address", e.target.value)}
                      placeholder={t("addressPlaceholder")}
                    />
                  </label>
                )}

                <label className="block space-y-2 text-sm font-medium">
                  {t("note")}
                  <textarea
                    maxLength={300}
                    value={values.note}
                    onChange={(e) => update("note", e.target.value)}
                    placeholder={t("notePlaceholder")}
                    rows={3}
                    className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  />
                </label>
              </div>
            </section>
          </div>

          <aside className="space-y-4 rounded-2xl border border-border bg-card p-5 lg:sticky lg:top-28">
            <h2 className="text-lg font-bold">{t("summary")}</h2>

            <p className="text-xs text-muted-foreground">{t("oneShipment")}</p>

            <div className="space-y-3">
              {items.map((item) => {
                const line = lineByKey.get(cartKey(item.productId, item.sku));
                return (
                  <div
                    key={cartKey(item.productId, item.sku)}
                    className="flex justify-between gap-3 text-sm"
                  >
                    <span className="min-w-0">
                      {line?.status === "ok" ? line.name : t("unavailableItem")}
                      <span className="text-muted-foreground">
                        {" "}
                        × {item.quantity}
                      </span>
                      {line?.status === "ok" && line.seller?.name && (
                        <span className="block text-xs text-muted-foreground">
                          {t("seller")}: {line.seller.name}
                        </span>
                      )}
                    </span>
                    <span className="shrink-0 font-medium">
                      {line?.status === "ok"
                        ? formatPrice(line.unitPrice * item.quantity, locale)
                        : "—"}
                    </span>
                  </div>
                );
              })}
            </div>

            <div className="border-t border-border pt-4">
              <div className="flex justify-between text-sm">
                <span className="text-muted-foreground">{t("subtotal")}</span>
                <span className="font-medium">
                  {formatPrice(subtotal, locale)}
                </span>
              </div>

              <div className="mt-3 flex justify-between text-sm">
                <span className="text-muted-foreground">
                  {t("deliveryFee")}
                </span>
                <span className="font-medium">
                  {selectedWilaya ? formatPrice(deliveryFee, locale) : "—"}
                </span>
              </div>

              <div className="mt-4 flex justify-between border-t border-border pt-4 text-base font-bold">
                <span>{t("total")}</span>
                <span>{formatPrice(estimatedTotal, locale)}</span>
              </div>
            </div>

            <p className="text-xs text-muted-foreground">{t("codNotice")}</p>

            <Button
              type="submit"
              disabled={busy || !values.communeId || !values.wilayaCode}
              className="h-12 w-full text-base font-bold"
            >
              {submitting ? (
                <Loader2 className="h-5 w-5 animate-spin" />
              ) : (
                t("confirmOrder")
              )}
            </Button>

            <Link
              href="/cart"
              className="block text-center text-sm text-primary hover:underline"
            >
              {t("backToCart")}
            </Link>
          </aside>
        </form>
      </Reveal>
    </div>
  );
}

export default function CheckoutPage() {
  return (
    <AuthGuard allowedRoles={["customer"]} redirectBack>
      <CheckoutContent />
    </AuthGuard>
  );
}
