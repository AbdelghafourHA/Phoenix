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
import { ApiError, apiClient } from "@/lib/api-client";
import { formatPrice } from "@/lib/format";
import { cartKey, fetchCartCheck } from "@/lib/cart";
import { productName } from "@/lib/product-name";
import { fetchDeliveryQuote, type DeliveryQuote } from "@/lib/shipping";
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

// The fields that can show an error message under them
type FieldKey = "fullName" | "phone" | "wilayaCode" | "communeId" | "address";
type FieldErrors = Partial<Record<FieldKey, string>>;

// Order on the page: the first wrong field gets the focus
const FIELD_ORDER: FieldKey[] = [
  "fullName",
  "phone",
  "wilayaCode",
  "communeId",
  "address",
];

// "0551 23-45-67", "+213551234567" and "٠٥٥١٢٣٤٥٦٧" are the SAME number.
// Same rules as the backend (validators/orderValidator.ts).
const normalizePhone = (value: string) =>
  value
    .replace(/[٠-٩]/g, (digit) => String(digit.charCodeAt(0) - 0x0660))
    .trim()
    .replace(/[\s.\-()]/g, "")
    .replace(/^(\+213|00213)/, "0");

const isValidPhone = (value: string) => {
  const phone = normalizePhone(value);
  return /^0[567]\d{8}$/.test(phone) || /^0[234]\d{7}$/.test(phone);
};

// The message under a field (nothing when there is no error)
function FieldError({ id, message }: { id: string; message?: string }) {
  if (!message) return null;
  return (
    <p id={id} role="alert" className="text-xs font-normal text-destructive">
      {message}
    </p>
  );
}

// The saved checkout key lives in localStorage as { key, cart }
const readSavedCheckoutKey = (storageKey: string): string | null => {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey) ?? "null");
    return typeof saved?.key === "string" ? saved.key : null;
  } catch {
    // Old format or corrupted value: the caller creates a new key
    return null;
  }
};

// Removes the saved key only if it is still `key`: never a newer key that
// another tab created in the meantime
const forgetCheckoutKey = (storageKey: string, key: string) => {
  if (readSavedCheckoutKey(storageKey) === key) {
    localStorage.removeItem(storageKey);
  }
};

function DeliveryOption({
  value,
  checked,
  label,
  price,
  note,
  onSelect,
}: {
  value: "office" | "home";
  checked: boolean;
  label: string;
  price: string;
  // A warning under the label (e.g. "not available for some of your items")
  note?: string;
  onSelect: () => void;
}) {
  return (
    <label className="flex cursor-pointer items-center gap-3 rounded-2xl border border-border bg-white p-4 transition-all has-[:checked]:border-primary has-[:checked]:bg-peach has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring">
      <input
        type="radio"
        className="h-4 w-4 accent-primary"
        name="deliveryType"
        value={value}
        checked={checked}
        onChange={onSelect}
      />
      <span className="flex-1 text-sm font-medium">
        {label}
        {note && (
          <span className="block text-xs font-normal text-destructive">
            {note}
          </span>
        )}
      </span>
      <span className="text-sm font-semibold">{price}</span>
    </label>
  );
}

function CheckoutContent() {
  const t = useTranslations("Checkout");
  const locale = useLocale();
  const router = useRouter();

  const hydrated = useHydrated();
  const items = useCartStore((state) => state.items);
  const removePurchasedItems = useCartStore(
    (state) => state.removePurchasedItems
  );
  const removeItems = useCartStore((state) => state.removeItems);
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
  const [errors, setErrors] = useState<FieldErrors>({});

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

    // Keep an existing key even if the cart changed. If its order was
    // committed but the response was lost, recovery must find that order
    // and subtract the quantities it actually purchased.
    let key = readSavedCheckoutKey(checkoutStorageKey);

    if (!key) {
      key = crypto.randomUUID();
      localStorage.setItem(
        checkoutStorageKey,
        JSON.stringify({ key, cart: cartSignature })
      );
    }

    // Syncing from localStorage (an external system) after hydration. Moving
    // this out of the effect would change how the key is kept across tabs.
    // eslint-disable-next-line react-hooks/set-state-in-effect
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

      const savedKey = readSavedCheckoutKey(checkoutStorageKey);
      if (savedKey) {
        setCheckoutKeyState({ ownerId: customerId, key: savedKey });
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

  // Prefill the name once the user's name is known, unless one was typed.
  // Adjusted during render (not in an effect) so it never renders a blank first.
  const [prefilledName, setPrefilledName] = useState(user?.name ?? "");
  if (user?.name && user.name !== prefilledName) {
    setPrefilledName(user.name);
    setValues((current) => ({
      ...current,
      fullName: current.fullName.trim() ? current.fullName : user.name,
    }));
  }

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

    forgetCheckoutKey(checkoutStorageKey, checkoutKey);

    // Applies a server-recovered order together with its side effects (cart,
    // localStorage, toast); these must stay in one step, so this stays here.
    // eslint-disable-next-line react-hooks/set-state-in-effect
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

  // Can every seller of the cart deliver to THIS commune, and for how much?
  // Asked for both delivery types, so each option shows its real price.
  const hasCommune = !!values.wilayaCode && !!values.communeId;
  const quoteEnabled =
    hydrated && !orderNumber && items.length > 0 && hasCommune;

  const buildQuoteQuery = (type: "office" | "home") => ({
    queryKey: [
      "checkout-quote",
      lookupKey,
      values.wilayaCode,
      values.communeId,
      type,
    ],
    queryFn: () =>
      fetchDeliveryQuote({
        items: items.map(({ productId, sku }) => ({ productId, sku })),
        wilayaCode: Number(values.wilayaCode),
        communeId: Number(values.communeId),
        type,
      }),
    enabled: quoteEnabled,
    staleTime: 0,
    retry: 1,
  });

  const officeQuoteQuery = useQuery(buildQuoteQuery("office"));
  const homeQuoteQuery = useQuery(buildQuoteQuery("home"));
  const quoteQuery = values.type === "home" ? homeQuoteQuery : officeQuoteQuery;
  const quote: DeliveryQuote | undefined = hasCommune
    ? quoteQuery.data
    : undefined;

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

  // Which cart lines can the sellers NOT deliver to this commune (for a delivery type)?
  const blockedFor = (data: DeliveryQuote | undefined) =>
    data
      ? items.filter((item) => {
          const row = data.items.find(
            (entry) =>
              entry.productId === item.productId && entry.sku === item.sku
          );
          // "removed" is already handled by the cart check
          return !!row && !row.deliverable && row.reason !== "removed";
        })
      : [];

  const blockedItems = blockedFor(quote);
  const otherType = values.type === "home" ? "office" : "home";
  const otherQuote = hasCommune
    ? (otherType === "home" ? homeQuoteQuery : officeQuoteQuery).data
    : undefined;
  // The other delivery type works for the whole cart: worth suggesting
  const otherTypeWorks =
    !!otherQuote &&
    otherQuote.zoneActive &&
    blockedFor(otherQuote).length === 0;

  const platformEstimate =
    selectedWilaya && values.type === "home"
      ? selectedWilaya.homePrice
      : selectedWilaya?.officePrice ?? 0;

  // With a commune chosen the server's quote decides (it knows the sellers'
  // own prices); before that, the platform price of the wilaya is an estimate
  const deliveryFee = quote ? quote.totalFee : platformEstimate;

  const estimatedTotal = subtotal + deliveryFee;

  const ownSellers = quote
    ? quote.sellers.filter((seller) => seller.deliverable && seller.ownDelivery)
    : [];
  const usesPlatform = quote
    ? quote.sellers.some((seller) => seller.deliverable && !seller.ownDelivery)
    : true;

  // A delivery price of 0 is really charged as 0 by the API: say "Free", not "DZD 0"
  const formatDeliveryPrice = (price: number) =>
    price === 0 ? t("freeDelivery") : formatPrice(price, locale);

  // The error disappears as soon as the customer starts fixing that field
  const clearError = (key: FieldKey) =>
    setErrors((current) => {
      if (!current[key]) return current;
      const next = { ...current };
      delete next[key];
      return next;
    });

  const update = <K extends keyof CheckoutValues>(
    key: K,
    value: CheckoutValues[K]
  ) => {
    setValues((current) => ({ ...current, [key]: value }));
    clearError(key as FieldKey);
  };

  // Shows the messages and puts the cursor on the first wrong field
  const showFieldErrors = (found: FieldErrors) => {
    setErrors(found);
    const first = FIELD_ORDER.find((field) => found[field]);
    if (first) document.getElementById(`checkout-${first}`)?.focus();
  };

  // What is wrong in the form right now (empty object = all good)
  const findFieldErrors = (): FieldErrors => {
    const found: FieldErrors = {};

    if (values.fullName.trim().length < 3) {
      found.fullName = t("fullNameInvalid");
    }
    if (!isValidPhone(values.phone)) {
      found.phone = t("phoneInvalid");
    }
    if (!values.wilayaCode) {
      found.wilayaCode = t("wilayaRequired");
    } else if (!values.communeId) {
      found.communeId = t("communeRequired");
    }
    if (values.type === "home" && values.address.trim().length < 5) {
      found.address = t("addressRequired");
    }

    return found;
  };

  // The backend's own field errors (e.g. "delivery.phone") -> our messages
  const mapServerFieldErrors = (
    serverErrors: { field: string }[]
  ): FieldErrors => {
    const messages: Record<string, [FieldKey, string]> = {
      "delivery.fullName": ["fullName", t("fullNameInvalid")],
      "delivery.phone": ["phone", t("phoneInvalid")],
      "delivery.wilayaCode": ["wilayaCode", t("wilayaRequired")],
      "delivery.communeId": ["communeId", t("communeRequired")],
      "delivery.address": ["address", t("addressRequired")],
    };

    const found: FieldErrors = {};
    for (const { field } of serverErrors) {
      const match = messages[field];
      if (match) found[match[0]] = match[1];
    }
    return found;
  };

  const submitOrder = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    if (submitting) return;

    // Field problems first: shown right under the fields
    const fieldErrors = findFieldErrors();
    if (Object.keys(fieldErrors).length > 0) {
      showFieldErrors(fieldErrors);
      return;
    }
    setErrors({});

    if (
      !checkoutKey ||
      recoveryQuery.isFetching ||
      cartQuery.isFetching ||
      wilayasQuery.isFetching ||
      communesQuery.isFetching ||
      quoteQuery.isFetching
    ) {
      toast.error(t("waitForData"));
      return;
    }

    if (!items.length) {
      toast.error(t("emptyCart"));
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

    // The chosen wilaya must still be one we deliver to (the list can change)
    if (!selectedWilaya) {
      showFieldErrors({ wilayaCode: t("wilayaRequired") });
      return;
    }

    // The server's delivery quote for this commune must be here and be good
    if (quoteQuery.isError || !quote) {
      toast.error(t("quoteError"));
      return;
    }
    if (!quote.zoneActive) {
      toast.error(t("zoneInactive"));
      return;
    }
    if (blockedItems.length > 0) {
      toast.error(t("notDeliverableToast"));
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
          expectedDeliveryFee: quote.totalFee,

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
            phone: normalizePhone(values.phone),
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

      forgetCheckoutKey(checkoutStorageKey, submittedCheckoutKey);

      setOrderTotal(response.data.order?.total ?? estimatedTotal);

      setOrderNumber(createdOrderNumber);

      toast.success(t("success"));
    } catch (caught) {
      // Network failures and our own throws are plain Errors: treat them as
      // status 0, which is what the checks below already assumed.
      const error =
        caught instanceof ApiError
          ? caught
          : new ApiError(caught instanceof Error ? caught.message : "", 0);

      // 409 with "issues" = the price or the stock of an item changed
      const itemsChanged =
        error.status === 409 &&
        Array.isArray(error.issues) &&
        error.issues.length > 0;

      const checkoutKeyConflict =
        error.status === 409 &&
        String(error.rawMessage ?? error.message).includes(
          "checkout key was already used"
        );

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

      // 400 with field details: show them under the fields, no toast
      if (error.status === 400 && Array.isArray(error.errors)) {
        const serverFieldErrors = mapServerFieldErrors(error.errors);
        if (Object.keys(serverFieldErrors).length > 0) {
          showFieldErrors(serverFieldErrors);
          return;
        }
      }

      // A seller stopped delivering to this commune while the customer was here
      const notDeliverable =
        itemsChanged &&
        (error.issues as { reason?: string }[]).some(
          (issue) => issue?.reason === "not_deliverable"
        );

      toast.error(
        notDeliverable
          ? t("notDeliverableToast")
          : itemsChanged
          ? t("itemsChanged")
          : error.message || t("orderError")
      );

      if (error.status === 409) {
        await Promise.all([
          cartQuery.refetch(),
          wilayasQuery.refetch(),
          officeQuoteQuery.refetch(),
          homeQuoteQuery.refetch(),
        ]);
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
          <div className="mb-5 rounded-full bg-green-500/10 p-5 text-green-600 ring-8 ring-green-500/5">
            <PackageCheck className="h-14 w-14" />
          </div>

          <h1 className="text-2xl font-bold sm:text-3xl">
            {t("successTitle")}
          </h1>

          <p className="mt-3 text-muted-foreground">
            {t("successDescription")}
          </p>

          <div className="mt-6 w-full rounded-[26px] bg-white p-6 shadow-lift ring-1 ring-black/[0.04]">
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
            <Button className="h-11 flex-1 rounded-full shadow-flame active:scale-95" onClick={() => router.push("/")}>
              {t("continueShopping")}
            </Button>
            <Button
              variant="outline"
              className="h-11 flex-1 rounded-full bg-white"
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
            className="mt-6 inline-flex h-11 items-center justify-center rounded-full bg-primary px-6 text-sm font-medium text-primary-foreground shadow-flame hover:bg-primary/90 active:scale-95"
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
    items.length === 0 ||
    // With a commune chosen, the delivery quote must be here and be good
    (hasCommune &&
      (quoteQuery.isFetching ||
        quoteQuery.isError ||
        !quote ||
        !quote.zoneActive ||
        blockedItems.length > 0));

  const nameForLocale = (item: { nameFr: string; nameAr: string }) =>
    locale === "ar" ? item.nameAr : item.nameFr;

  return (
    <div className="container mx-auto px-4 py-8 md:px-6 md:py-12">
      <h1 className="anim-up mb-8 text-3xl font-bold sm:text-4xl">
        {t("title")}
      </h1>

      {unavailable.length > 0 && (
        <Reveal>
          <div
            role="alert"
            className="mb-6 rounded-2xl border border-destructive/40 bg-destructive/5 p-4 text-sm text-destructive"
          >
            {t("unavailable")}
          </div>
        </Reveal>
      )}

      <Reveal delay={80}>
        <form
          noValidate
          onSubmit={submitOrder}
          className="grid items-start gap-8 lg:grid-cols-[minmax(0,1fr)_22rem] [&_[data-slot=input]]:h-11 [&_[data-slot=input]]:rounded-xl [&_[data-slot=input]]:border-transparent [&_[data-slot=input]]:bg-secondary [&_[data-slot=input]]:px-4 [&_[data-slot=input]:focus-visible]:border-primary [&_[data-slot=input]:focus-visible]:bg-white [&_[data-slot=input]:focus-visible]:ring-4 [&_[data-slot=input]:focus-visible]:ring-primary/15"
        >
          <div className="space-y-6">
            <section className="rounded-[26px] bg-white p-5 shadow-card ring-1 ring-black/[0.04] sm:p-7">
              <h2 className="mb-5 text-xl font-bold">
                {t("customerInformation")}
              </h2>

              <div className="space-y-4">
                <label className="block space-y-2 text-sm font-medium">
                  {t("fullName")}
                  <Input
                    id="checkout-fullName"
                    required
                    minLength={3}
                    maxLength={80}
                    aria-invalid={!!errors.fullName}
                    aria-describedby={
                      errors.fullName ? "checkout-fullName-error" : undefined
                    }
                    className={errors.fullName ? "border-destructive" : ""}
                    value={values.fullName}
                    onChange={(e) => update("fullName", e.target.value)}
                    placeholder={t("fullNamePlaceholder")}
                  />
                  <FieldError
                    id="checkout-fullName-error"
                    message={errors.fullName}
                  />
                </label>

                <label className="block space-y-2 text-sm font-medium">
                  {t("phone")}
                  <Input
                    id="checkout-phone"
                    required
                    type="tel"
                    inputMode="tel"
                    autoComplete="tel"
                    maxLength={20}
                    aria-invalid={!!errors.phone}
                    aria-describedby={
                      errors.phone ? "checkout-phone-error" : undefined
                    }
                    className={errors.phone ? "border-destructive" : ""}
                    value={values.phone}
                    onChange={(e) => update("phone", e.target.value)}
                    // Check the number as soon as he leaves the field (an empty
                    // field is only reported on submit)
                    onBlur={(e) => {
                      const phone = e.target.value;
                      if (phone.trim() && !isValidPhone(phone)) {
                        setErrors((current) => ({
                          ...current,
                          phone: t("phoneInvalid"),
                        }));
                      }
                    }}
                    placeholder="0550 00 00 00"
                  />
                  <FieldError
                    id="checkout-phone-error"
                    message={errors.phone}
                  />
                </label>
              </div>
            </section>

            <section className="rounded-[26px] bg-white p-5 shadow-card ring-1 ring-black/[0.04] sm:p-7">
              <h2 className="mb-5 text-xl font-bold">
                {t("deliveryInformation")}
              </h2>

              <div className="space-y-4">
                <label className="block space-y-2 text-sm font-medium">
                  {t("wilaya")}
                  <select
                    id="checkout-wilayaCode"
                    required
                    aria-invalid={!!errors.wilayaCode}
                    aria-describedby={
                      errors.wilayaCode
                        ? "checkout-wilayaCode-error"
                        : undefined
                    }
                    value={values.wilayaCode}
                    onChange={(e) => {
                      setValues((current) => ({
                        ...current,
                        wilayaCode: e.target.value,
                        communeId: "",
                      }));
                      clearError("wilayaCode");
                      clearError("communeId");
                    }}
                    className={`h-11 w-full rounded-xl border bg-secondary px-4 text-sm outline-none transition-colors focus-visible:border-primary focus-visible:bg-white focus-visible:ring-4 focus-visible:ring-primary/15 ${
                      errors.wilayaCode ? "border-destructive" : "border-transparent"
                    }`}
                  >
                    <option value="">{t("selectWilaya")}</option>
                    {wilayasQuery.data?.map((wilaya) => (
                      <option key={wilaya.wilayaCode} value={wilaya.wilayaCode}>
                        {wilaya.wilayaCode} - {nameForLocale(wilaya)}
                      </option>
                    ))}
                  </select>
                  <FieldError
                    id="checkout-wilayaCode-error"
                    message={errors.wilayaCode}
                  />
                </label>

                <label className="block space-y-2 text-sm font-medium">
                  {t("commune")}
                  <select
                    id="checkout-communeId"
                    required
                    aria-invalid={!!errors.communeId}
                    aria-describedby={
                      errors.communeId ? "checkout-communeId-error" : undefined
                    }
                    disabled={!values.wilayaCode || communesQuery.isLoading}
                    value={values.communeId}
                    onChange={(e) => update("communeId", e.target.value)}
                    className={`h-11 w-full rounded-xl border bg-secondary px-4 text-sm outline-none transition-colors focus-visible:border-primary focus-visible:bg-white focus-visible:ring-4 focus-visible:ring-primary/15 disabled:opacity-50 ${
                      errors.communeId ? "border-destructive" : "border-transparent"
                    }`}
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
                  <FieldError
                    id="checkout-communeId-error"
                    message={errors.communeId}
                  />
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

                  <DeliveryOption
                    value="office"
                    checked={values.type === "office"}
                    label={t("officeDelivery")}
                    price={
                      hasCommune && officeQuoteQuery.data
                        ? blockedFor(officeQuoteQuery.data).length > 0
                          ? "—"
                          : formatDeliveryPrice(officeQuoteQuery.data.totalFee)
                        : selectedWilaya
                        ? formatDeliveryPrice(selectedWilaya.officePrice)
                        : "—"
                    }
                    note={
                      hasCommune && blockedFor(officeQuoteQuery.data).length > 0
                        ? t("notForAllItems")
                        : undefined
                    }
                    onSelect={() => {
                      update("type", "office");
                      clearError("address");
                    }}
                  />
                  <DeliveryOption
                    value="home"
                    checked={values.type === "home"}
                    label={t("homeDelivery")}
                    price={
                      hasCommune && homeQuoteQuery.data
                        ? blockedFor(homeQuoteQuery.data).length > 0
                          ? "—"
                          : formatDeliveryPrice(homeQuoteQuery.data.totalFee)
                        : selectedWilaya
                        ? formatDeliveryPrice(selectedWilaya.homePrice)
                        : "—"
                    }
                    note={
                      hasCommune && blockedFor(homeQuoteQuery.data).length > 0
                        ? t("notForAllItems")
                        : undefined
                    }
                    onSelect={() => update("type", "home")}
                  />
                </div>

                {hasCommune && quoteQuery.isError && (
                  <div className="text-sm text-destructive">
                    <p>{t("quoteError")}</p>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => quoteQuery.refetch()}
                      className="mt-2"
                    >
                      {t("retry")}
                    </Button>
                  </div>
                )}

                {quote && !quote.zoneActive && (
                  <div
                    role="alert"
                    className="rounded-2xl border border-destructive/40 bg-destructive/5 p-4 text-sm text-destructive"
                  >
                    {t("zoneInactive")}
                  </div>
                )}

                {quote && blockedItems.length > 0 && (
                  <div
                    role="alert"
                    className="rounded-2xl border border-destructive/40 bg-destructive/5 p-4 text-sm"
                  >
                    <p className="font-semibold text-destructive">
                      {t("notDeliverableTitle", {
                        place:
                          communesQuery.data
                            ?.filter(
                              (commune) =>
                                String(commune.id) === values.communeId
                            )
                            .map((commune) => nameForLocale(commune))[0] ?? "",
                      })}
                    </p>
                    <ul className="mt-2 space-y-1.5">
                      {blockedItems.map((item) => {
                        const line = lineByKey.get(
                          cartKey(item.productId, item.sku)
                        );
                        const row = quote.items.find(
                          (entry) =>
                            entry.productId === item.productId &&
                            entry.sku === item.sku
                        );
                        const sellerName =
                          line?.status === "ok" ||
                          line?.status === "out_of_stock"
                            ? line.seller?.name
                            : undefined;
                        return (
                          <li key={cartKey(item.productId, item.sku)}>
                            <span className="font-medium">
                              {line?.status === "ok" ||
                              line?.status === "out_of_stock"
                                ? productName(line, locale)
                                : t("unavailableItem")}
                            </span>
                            <span className="block text-xs text-muted-foreground">
                              {sellerName ? `${sellerName}: ` : ""}
                              {row?.reason === "no_office"
                                ? t("reasonNoOffice")
                                : t("reasonNotCovered")}
                            </span>
                          </li>
                        );
                      })}
                    </ul>
                    <div className="mt-3 flex flex-wrap gap-2">
                      {otherTypeWorks && (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => {
                            update("type", otherType);
                            clearError("address");
                          }}
                        >
                          {otherType === "home"
                            ? t("switchToHome")
                            : t("switchToOffice")}
                        </Button>
                      )}
                      <Button
                        type="button"
                        variant="destructive"
                        size="sm"
                        onClick={() => {
                          removeItems(
                            blockedItems.map(({ productId, sku }) => ({
                              productId,
                              sku,
                            }))
                          );
                          toast.success(t("removedUnavailable"));
                        }}
                      >
                        {t("removeUnavailable")}
                      </Button>
                    </div>
                  </div>
                )}

                {values.type === "home" && (
                  <label className="block space-y-2 text-sm font-medium">
                    {t("address")}
                    <Input
                      id="checkout-address"
                      required
                      minLength={5}
                      maxLength={200}
                      aria-invalid={!!errors.address}
                      aria-describedby={
                        errors.address ? "checkout-address-error" : undefined
                      }
                      className={errors.address ? "border-destructive" : ""}
                      value={values.address}
                      onChange={(e) => update("address", e.target.value)}
                      placeholder={t("addressPlaceholder")}
                    />
                    <FieldError
                      id="checkout-address-error"
                      message={errors.address}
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
                    className="w-full rounded-xl border border-transparent bg-secondary px-4 py-3 text-sm outline-none transition-colors focus-visible:border-primary focus-visible:bg-white focus-visible:ring-4 focus-visible:ring-primary/15"
                  />
                </label>
              </div>
            </section>
          </div>

          <aside className="space-y-4 rounded-[26px] bg-white p-5 shadow-lift ring-1 ring-black/[0.04] sm:p-6 lg:sticky lg:top-28">
            <h2 className="text-lg font-bold">{t("summary")}</h2>

            <p className="text-xs text-muted-foreground">
              {ownSellers.length > 0 ? t("mixedDelivery") : t("oneShipment")}
            </p>

            <div className="space-y-3">
              {items.map((item) => {
                const line = lineByKey.get(cartKey(item.productId, item.sku));
                return (
                  <div
                    key={cartKey(item.productId, item.sku)}
                    className="flex justify-between gap-3 text-sm"
                  >
                    <span className="min-w-0">
                      {line?.status === "ok"
                        ? productName(line, locale)
                        : t("unavailableItem")}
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

              {quote && ownSellers.length > 0 ? (
                <div className="mt-3 space-y-2 text-sm">
                  {usesPlatform && (
                    <div className="flex justify-between gap-3">
                      <span className="text-muted-foreground">
                        {t("platformDelivery")}
                      </span>
                      <span className="font-medium">
                        {formatDeliveryPrice(quote.platformFee)}
                      </span>
                    </div>
                  )}
                  {ownSellers.map((seller) => (
                    <div
                      key={seller.sellerId}
                      className="flex justify-between gap-3"
                    >
                      <span className="text-muted-foreground">
                        {t("deliveryBy", { seller: seller.sellerName })}
                      </span>
                      <span className="shrink-0 font-medium">
                        {formatDeliveryPrice(seller.fee)}
                      </span>
                    </div>
                  ))}
                  <div className="flex justify-between gap-3 border-t border-dashed border-border pt-2">
                    <span className="text-muted-foreground">
                      {t("deliveryFee")}
                    </span>
                    <span className="font-medium">
                      {blockedItems.length > 0
                        ? "—"
                        : formatDeliveryPrice(deliveryFee)}
                    </span>
                  </div>
                </div>
              ) : (
                <div className="mt-3 flex justify-between text-sm">
                  <span className="text-muted-foreground">
                    {t("deliveryFee")}
                  </span>
                  <span className="font-medium">
                    {blockedItems.length > 0
                      ? "—"
                      : selectedWilaya && (!hasCommune || quote)
                      ? formatDeliveryPrice(deliveryFee)
                      : selectedWilaya && hasCommune
                      ? "…"
                      : "—"}
                  </span>
                </div>
              )}

              <div className="mt-4 flex justify-between border-t border-border pt-4 text-base font-bold">
                <span>{t("total")}</span>
                <span>
                  {blockedItems.length > 0
                    ? "—"
                    : formatPrice(estimatedTotal, locale)}
                </span>
              </div>
            </div>

            <p className="text-xs text-muted-foreground">{t("codNotice")}</p>

            <Button
              type="submit"
              disabled={busy}
              className="h-12 w-full rounded-full text-base font-bold shadow-flame active:scale-[0.98] disabled:shadow-none"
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
