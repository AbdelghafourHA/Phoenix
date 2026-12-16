import Product from "../models/Product";
import type { OrderActor, OrderStatus } from "./orderStatus";
import { isLang, type Lang, type MailItem } from "./emailTemplates";
import { notifyMany, type NotifyInput } from "./notify";
import { pickProductName } from "./productName";

// A seller is warned when a product's total stock falls to this number or less
export const LOW_STOCK_THRESHOLD = 5;

// The language the customer was using when he placed the order
// (sent by the frontend in the X-Locale header). Anything else -> Arabic.
export const readLocale = (value: unknown): Lang => {
  const raw = Array.isArray(value) ? value[0] : value;
  return isLang(raw) ? raw : "ar";
};

const orderLang = (order: any): Lang =>
  isLang(order.locale) ? order.locale : "ar";

// ---------------------------------------------------------------------------
// A new order was placed
// order = the saved order as a plain object (see createOrder)
// ---------------------------------------------------------------------------

export const notifyOrderPlaced = async (order: any): Promise<void> => {
  const lang = orderLang(order);
  const inputs: NotifyInput[] = [];
  const groups: any[] = order.sellerGroups ?? [];

  // 1. The customer: one notification for the whole checkout, with the details
  const items: MailItem[] = groups.flatMap((group) =>
    (group.items ?? []).map((item: any) => {
      const options = Object.values(item.attributes ?? {}).filter(Boolean);
      // The product name in the customer's language
      const itemName = pickProductName(
        item.name,
        { fr: item.nameFr, en: item.nameEn },
        lang
      );
      return {
        name: options.length
          ? `${itemName} (${options.join(" / ")})`
          : itemName,
        quantity: item.quantity,
        lineTotal: item.lineTotal,
      };
    })
  );

  const delivery = order.delivery ?? {};
  const place =
    lang === "ar"
      ? [delivery.wilayaNameAr, delivery.communeNameAr]
      : [delivery.wilayaNameFr, delivery.communeNameFr];

  inputs.push({
    userId: order.customer,
    type: "order_placed",
    params: { orderNumber: order.orderNumber, total: order.total },
    link: "/profile/orders",
    mail: {
      lang,
      extra: {
        items,
        subtotal: order.subtotal,
        deliveryFee: order.deliveryFee,
        total: order.total,
        place: place.filter(Boolean).join(", "),
      },
    },
  });

  // 2. Each seller: only his own part of the order
  for (const group of groups) {
    inputs.push({
      userId: group.seller,
      type: "seller_new_order",
      params: {
        orderNumber: order.orderNumber,
        itemsCount: (group.items ?? []).reduce(
          (sum: number, item: any) => sum + item.quantity,
          0
        ),
        total: group.subtotal,
      },
      link: "/seller/orders",
      // no lang: the email is written in the seller's own language
      mail: {},
    });
  }

  await notifyMany(inputs);

  // 3. Stock warnings (a failure here must not hide the notifications above)
  try {
    await notifyLowStock(groups);
  } catch (error) {
    console.error("🔔 Stock warnings failed:", error);
  }
};

// The seller is warned ONLY when the stock crosses the line with this order,
// so a product that stays low does not warn again at every order.
const notifyLowStock = async (groups: any[]): Promise<void> => {
  const bought = new Map<string, number>();
  for (const group of groups) {
    for (const item of group.items ?? []) {
      const id = String(item.product);
      bought.set(id, (bought.get(id) ?? 0) + item.quantity);
    }
  }
  if (bought.size === 0) return;

  const products = await Product.find({ _id: { $in: [...bought.keys()] } })
    .select("name sellerId variants.stock")
    .lean();

  const inputs: NotifyInput[] = [];

  for (const product of products) {
    const after = product.variants.reduce((sum, v) => sum + v.stock, 0);
    const before = after + (bought.get(String(product._id)) ?? 0);

    if (after === 0 && before > 0) {
      inputs.push({
        userId: product.sellerId,
        type: "stock_out",
        params: { productName: product.name },
        link: "/seller/products",
      });
    } else if (after <= LOW_STOCK_THRESHOLD && before > LOW_STOCK_THRESHOLD) {
      inputs.push({
        userId: product.sellerId,
        type: "stock_low",
        params: { productName: product.name, stock: after },
        link: "/seller/products",
      });
    }
  }

  await notifyMany(inputs);
};

// ---------------------------------------------------------------------------
// The status of one or more seller groups changed
// ---------------------------------------------------------------------------

export interface ChangedGroup {
  seller: string;
  sellerName: string;
  status: OrderStatus;
}

export const notifyOrderStatusChange = async ({
  order,
  actor,
  changed,
}: {
  order: any;
  actor: OrderActor;
  changed: ChangedGroup[];
}): Promise<void> => {
  const lang = orderLang(order);
  const inputs: NotifyInput[] = [];

  for (const group of changed) {
    // The customer follows every step (email only for shipped / delivered / cancelled).
    // When the customer cancels his own order he does not need to be told.
    if (actor !== "customer") {
      inputs.push({
        userId: order.customer,
        type: "order_status",
        params: {
          orderNumber: order.orderNumber,
          sellerName: group.sellerName,
          status: group.status,
        },
        link: "/profile/orders",
        mail: { lang },
      });
    }

    // The seller is told when somebody ELSE cancels his part of the order
    if (group.status === "cancelled" && actor !== "seller") {
      inputs.push({
        userId: group.seller,
        type: "seller_order_cancelled",
        params: { orderNumber: order.orderNumber, by: actor },
        link: "/seller/orders",
      });
    }
  }

  await notifyMany(inputs);
};
