import type {
  NotificationParams,
  NotificationType,
} from "../models/Notification";

// The languages of the store (customers). Seller and admin emails are Arabic,
// like their dashboards.
export type Lang = "ar" | "fr" | "en";

export const LANGS: readonly Lang[] = ["ar", "fr", "en"];

export const isLang = (value: unknown): value is Lang =>
  typeof value === "string" && (LANGS as readonly string[]).includes(value);

export interface EmailContent {
  subject: string;
  html: string;
  text: string;
}

export interface MailItem {
  name: string;
  quantity: number;
  lineTotal: number;
}

// Extra data only the email needs (the bell stays small)
export interface MailExtra {
  items?: MailItem[];
  subtotal?: number;
  deliveryFee?: number;
  total?: number;
  // "Alger, Bab Ezzouar"
  place?: string;
}

// Customers get an email only for the important steps
const CUSTOMER_STATUS_EMAILS = ["shipped", "delivered", "cancelled"];

export const shouldEmail = (
  type: NotificationType,
  params: NotificationParams
): boolean => {
  switch (type) {
    case "order_placed":
    case "seller_new_order":
    case "account_disabled":
    case "account_enabled":
      return true;
    case "order_status":
      return CUSTOMER_STATUS_EMAILS.includes(String(params.status));
    default:
      return false;
  }
};

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

// Every value that comes from a user (names, products...) goes through this
const esc = (value: unknown): string =>
  String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");

const LOCALES: Record<Lang, string> = {
  ar: "ar-DZ",
  fr: "fr-DZ",
  en: "en-US",
};

const money = (amount: number, lang: Lang): string =>
  new Intl.NumberFormat(LOCALES[lang], {
    style: "currency",
    currency: "DZD",
    maximumFractionDigits: 0,
  }).format(amount);

// CLIENT_URL can hold several addresses separated by commas: use the first
const clientBase = (): string =>
  (process.env.CLIENT_URL || "http://localhost:3000")
    .split(",")[0]
    .trim()
    .replace(/\/+$/, "");

export const absoluteLink = (lang: Lang, link: string): string =>
  `${clientBase()}/${lang}${link.startsWith("/") ? link : `/${link}`}`;

// ---------------------------------------------------------------------------
// Texts
// ---------------------------------------------------------------------------

interface Texts {
  hello: (name?: string) => string;
  footer: string;
  orderPlacedSubject: (n: string) => string;
  orderPlacedTitle: string;
  orderPlacedIntro: (n: string) => string;
  item: string;
  qty: string;
  price: string;
  subtotal: string;
  delivery: string;
  total: string;
  deliveryTo: string;
  cod: string;
  trackOrders: string;
  statusSubject: Record<string, (n: string) => string>;
  statusTitle: Record<string, string>;
  statusBody: Record<string, (n: string, seller: string) => string>;
}

const TEXTS: Record<Lang, Texts> = {
  ar: {
    hello: () => "مرحباً،",
    footer: "Phoenix Mall",
    orderPlacedSubject: (n) => `تم استلام طلبك ${n}`,
    orderPlacedTitle: "شكراً لطلبك!",
    orderPlacedIntro: (n) =>
      `استلمنا طلبك رقم ${n}. سيقوم البائعون بتجهيزه، وسنخبرك عند كل خطوة.`,
    item: "المنتج",
    qty: "الكمية",
    price: "السعر",
    subtotal: "مجموع المنتجات",
    delivery: "التوصيل",
    total: "المجموع",
    deliveryTo: "التوصيل إلى",
    cod: "الدفع عند الاستلام",
    trackOrders: "متابعة طلباتي",
    statusSubject: {
      shipped: (n) => `تم شحن طلبك ${n}`,
      delivered: (n) => `تم تسليم طلبك ${n}`,
      cancelled: (n) => `تم إلغاء جزء من طلبك ${n}`,
    },
    statusTitle: {
      shipped: "طلبك في الطريق",
      delivered: "تم التسليم",
      cancelled: "تم الإلغاء",
    },
    statusBody: {
      shipped: (n, s) => `تم شحن منتجات البائع ${s} من طلبك رقم ${n}.`,
      delivered: (n, s) =>
        `تم تسليم منتجات البائع ${s} من طلبك رقم ${n}. نتمنى أن ينال إعجابك!`,
      cancelled: (n, s) =>
        `تم إلغاء منتجات البائع ${s} من طلبك رقم ${n}. نعتذر عن ذلك.`,
    },
  },
  fr: {
    hello: () => "Bonjour,",
    footer: "Phoenix Mall",
    orderPlacedSubject: (n) => `Commande ${n} reçue`,
    orderPlacedTitle: "Merci pour votre commande !",
    orderPlacedIntro: (n) =>
      `Nous avons bien reçu votre commande n° ${n}. Les vendeurs la préparent et nous vous informerons à chaque étape.`,
    item: "Article",
    qty: "Qté",
    price: "Prix",
    subtotal: "Sous-total",
    delivery: "Livraison",
    total: "Total",
    deliveryTo: "Livraison à",
    cod: "Paiement à la livraison",
    trackOrders: "Suivre mes commandes",
    statusSubject: {
      shipped: (n) => `Votre commande ${n} est expédiée`,
      delivered: (n) => `Votre commande ${n} est livrée`,
      cancelled: (n) => `Une partie de votre commande ${n} est annulée`,
    },
    statusTitle: {
      shipped: "Votre commande est en route",
      delivered: "Commande livrée",
      cancelled: "Commande annulée",
    },
    statusBody: {
      shipped: (n, s) =>
        `Les articles du vendeur ${s} de votre commande n° ${n} ont été expédiés.`,
      delivered: (n, s) =>
        `Les articles du vendeur ${s} de votre commande n° ${n} ont été livrés. Nous espérons qu'ils vous plairont !`,
      cancelled: (n, s) =>
        `Les articles du vendeur ${s} de votre commande n° ${n} ont été annulés. Nous nous en excusons.`,
    },
  },
  en: {
    hello: () => "Hello,",
    footer: "Phoenix Mall",
    orderPlacedSubject: (n) => `Order ${n} received`,
    orderPlacedTitle: "Thank you for your order!",
    orderPlacedIntro: (n) =>
      `We received your order ${n}. The sellers are preparing it and we will keep you posted at every step.`,
    item: "Item",
    qty: "Qty",
    price: "Price",
    subtotal: "Subtotal",
    delivery: "Delivery",
    total: "Total",
    deliveryTo: "Delivering to",
    cod: "Cash on delivery",
    trackOrders: "Track my orders",
    statusSubject: {
      shipped: (n) => `Your order ${n} has shipped`,
      delivered: (n) => `Your order ${n} was delivered`,
      cancelled: (n) => `Part of your order ${n} was cancelled`,
    },
    statusTitle: {
      shipped: "Your order is on its way",
      delivered: "Order delivered",
      cancelled: "Order cancelled",
    },
    statusBody: {
      shipped: (n, s) =>
        `The items from seller ${s} in your order ${n} have shipped.`,
      delivered: (n, s) =>
        `The items from seller ${s} in your order ${n} were delivered. We hope you enjoy them!`,
      cancelled: (n, s) =>
        `The items from seller ${s} in your order ${n} were cancelled. We are sorry about that.`,
    },
  },
};

// ---------------------------------------------------------------------------
// HTML frame (tables + inline styles: the only thing every mail app supports)
// ---------------------------------------------------------------------------

export const frame = (
  lang: Lang,
  title: string,
  body: string,
  cta?: { label: string; href: string }
): string => {
  const rtl = lang === "ar";
  const align = rtl ? "right" : "left";

  return `<!DOCTYPE html>
<html lang="${lang}" dir="${rtl ? "rtl" : "ltr"}">
<body style="margin:0;padding:24px 12px;background:#f3f4f6;font-family:Arial,Helvetica,sans-serif;color:#111827;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;margin:0 auto;background:#ffffff;border-radius:12px;">
    <tr><td style="padding:28px 28px 8px;text-align:${align};">
      <h1 style="margin:0 0 12px;font-size:20px;">${esc(title)}</h1>
    </td></tr>
    <tr><td style="padding:0 28px 8px;text-align:${align};font-size:15px;line-height:1.6;">
      ${body}
    </td></tr>
    ${
      cta
        ? `<tr><td style="padding:16px 28px 8px;text-align:${align};">
      <a href="${esc(
        cta.href
      )}" style="display:inline-block;background:#111827;color:#ffffff;text-decoration:none;padding:12px 22px;border-radius:8px;font-size:15px;">${esc(
            cta.label
          )}</a>
    </td></tr>`
        : ""
    }
    <tr><td style="padding:24px 28px;text-align:${align};font-size:12px;color:#6b7280;">Phoenix Mall</td></tr>
  </table>
</body>
</html>`;
};

export const paragraph = (text: string): string =>
  `<p style="margin:0 0 12px;">${esc(text)}</p>`;

// ---------------------------------------------------------------------------
// The emails
// ---------------------------------------------------------------------------

const orderPlacedEmail = (
  lang: Lang,
  params: NotificationParams,
  extra: MailExtra | undefined,
  link: string
): EmailContent => {
  const t = TEXTS[lang];
  const orderNumber = String(params.orderNumber ?? "");
  const align = lang === "ar" ? "right" : "left";
  const cell = `padding:8px 4px;border-bottom:1px solid #e5e7eb;text-align:${align};font-size:14px;`;

  const rows = (extra?.items ?? [])
    .map(
      (item) => `<tr>
        <td style="${cell}">${esc(item.name)}</td>
        <td style="${cell}">${esc(item.quantity)}</td>
        <td style="${cell}">${esc(money(item.lineTotal, lang))}</td>
      </tr>`
    )
    .join("");

  const totals: [string, number | undefined, boolean][] = [
    [t.subtotal, extra?.subtotal, false],
    [t.delivery, extra?.deliveryFee, false],
    [t.total, extra?.total ?? Number(params.total), true],
  ];

  const totalRows = totals
    .filter(([, value]) => typeof value === "number" && !Number.isNaN(value))
    .map(
      ([label, value, bold]) => `<tr>
        <td colspan="2" style="${cell}${bold ? "font-weight:bold;" : ""}">${esc(
        label
      )}</td>
        <td style="${cell}${bold ? "font-weight:bold;" : ""}">${esc(
        money(value as number, lang)
      )}</td>
      </tr>`
    )
    .join("");

  const body = `${paragraph(t.orderPlacedIntro(orderNumber))}
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:12px 0;border-collapse:collapse;">
      <tr>
        <th style="${cell}color:#6b7280;font-weight:normal;">${esc(t.item)}</th>
        <th style="${cell}color:#6b7280;font-weight:normal;">${esc(t.qty)}</th>
        <th style="${cell}color:#6b7280;font-weight:normal;">${esc(
    t.price
  )}</th>
      </tr>
      ${rows}
      ${totalRows}
    </table>
    ${extra?.place ? paragraph(`${t.deliveryTo}: ${extra.place}`) : ""}
    ${paragraph(t.cod)}`;

  const text = [
    t.orderPlacedIntro(orderNumber),
    ...(extra?.items ?? []).map(
      (item) =>
        `- ${item.name} x${item.quantity}: ${money(item.lineTotal, lang)}`
    ),
    `${t.total}: ${money(extra?.total ?? Number(params.total), lang)}`,
    t.cod,
    `${t.trackOrders}: ${absoluteLink(lang, link)}`,
  ].join("\n");

  return {
    subject: t.orderPlacedSubject(orderNumber),
    html: frame(lang, t.orderPlacedTitle, body, {
      label: t.trackOrders,
      href: absoluteLink(lang, link),
    }),
    text,
  };
};

const orderStatusEmail = (
  lang: Lang,
  params: NotificationParams,
  link: string
): EmailContent | null => {
  const t = TEXTS[lang];
  const status = String(params.status);
  const subject = t.statusSubject[status];
  const bodyText = t.statusBody[status];
  if (!subject || !bodyText) return null;

  const orderNumber = String(params.orderNumber ?? "");
  const message = bodyText(orderNumber, String(params.sellerName ?? ""));

  return {
    subject: subject(orderNumber),
    html: frame(lang, t.statusTitle[status], paragraph(message), {
      label: t.trackOrders,
      href: absoluteLink(lang, link),
    }),
    text: `${message}\n${t.trackOrders}: ${absoluteLink(lang, link)}`,
  };
};

// Seller / admin emails: Arabic only
const arabicEmail = (
  subject: string,
  title: string,
  message: string,
  cta: { label: string; link: string } | null
): EmailContent => ({
  subject,
  html: frame(
    "ar",
    title,
    paragraph(message),
    cta ? { label: cta.label, href: absoluteLink("ar", cta.link) } : undefined
  ),
  text: cta ? `${message}\n${absoluteLink("ar", cta.link)}` : message,
});

// Returns null when this notification has no email
export const buildEmail = (
  type: NotificationType,
  lang: Lang,
  params: NotificationParams,
  link: string,
  extra?: MailExtra
): EmailContent | null => {
  switch (type) {
    case "order_placed":
      return orderPlacedEmail(lang, params, extra, link);

    case "order_status":
      return orderStatusEmail(lang, params, link);

    case "seller_new_order": {
      const n = String(params.orderNumber ?? "");
      return arabicEmail(
        `طلب جديد ${n}`,
        "لديك طلب جديد",
        `وصلك طلب جديد رقم ${n} يحتوي على ${
          params.itemsCount ?? ""
        } منتج بقيمة ${money(
          Number(params.total) || 0,
          "ar"
        )}. يرجى تأكيده في أقرب وقت.`,
        { label: "عرض الطلبات", link }
      );
    }

    case "account_disabled":
      return arabicEmail(
        "تم تعطيل حسابك",
        "تم تعطيل حسابك",
        "قامت إدارة المنصة بتعطيل حسابك. لا يمكنك تسجيل الدخول أو البيع إلى أن يُعاد تفعيله. للاستفسار تواصل مع الإدارة.",
        null
      );

    case "account_enabled":
      return arabicEmail(
        "تمت إعادة تفعيل حسابك",
        "تمت إعادة تفعيل حسابك",
        "قامت إدارة المنصة بإعادة تفعيل حسابك. يمكنك الآن تسجيل الدخول ومتابعة البيع.",
        { label: "لوحة التحكم", link }
      );

    default:
      return null;
  }
};
