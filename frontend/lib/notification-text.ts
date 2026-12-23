import { formatPrice } from "@/lib/format";

export type NotificationLang = "ar" | "fr" | "en";

// What the backend sends (see backend/models/Notification.ts)
export interface AppNotification {
  _id: string;
  type: string;
  params: Record<string, string | number>;
  link: string;
  readAt: string | null;
  createdAt: string;
}

// The words around the bell itself
export const BELL_TEXT: Record<
  NotificationLang,
  {
    title: string;
    markAll: string;
    empty: string;
    loadError: string;
    retry: string;
    unread: (count: number) => string;
  }
> = {
  ar: {
    title: "الإشعارات",
    markAll: "تعليم الكل كمقروء",
    empty: "لا توجد إشعارات بعد",
    loadError: "تعذّر تحميل الإشعارات",
    retry: "إعادة المحاولة",
    unread: (count) => `الإشعارات (${count} غير مقروءة)`,
  },
  fr: {
    title: "Notifications",
    markAll: "Tout marquer comme lu",
    empty: "Aucune notification pour le moment",
    loadError: "Impossible de charger les notifications",
    retry: "Réessayer",
    unread: (count) => `Notifications (${count} non lues)`,
  },
  en: {
    title: "Notifications",
    markAll: "Mark all as read",
    empty: "No notifications yet",
    loadError: "Could not load notifications",
    retry: "Try again",
    unread: (count) => `Notifications (${count} unread)`,
  },
};

type Text = { title: string; body: string };

const str = (value: unknown) => (value == null ? "" : String(value));

// The sentence of a notification, in the language of the screen.
// Unknown types (a future type on an old frontend) are shown as a plain line.
export function notificationText(
  notification: Pick<AppNotification, "type" | "params">,
  lang: NotificationLang
): Text {
  const p = notification.params ?? {};
  const n = str(p.orderNumber);
  const seller = str(p.sellerName);
  const product = str(p.productName);

  switch (notification.type) {
    case "order_placed": {
      const total = formatPrice(Number(p.total) || 0, lang);
      return {
        ar: { title: "تم استلام طلبك", body: `طلب رقم ${n} • ${total}` },
        fr: { title: "Commande reçue", body: `Commande ${n} • ${total}` },
        en: { title: "Order received", body: `Order ${n} • ${total}` },
      }[lang];
    }

    case "order_status": {
      const status = str(p.status);
      const titles: Record<string, Record<NotificationLang, string>> = {
        confirmed: {
          ar: "تم تأكيد طلبك",
          fr: "Commande confirmée",
          en: "Order confirmed",
        },
        shipped: {
          ar: "تم شحن طلبك",
          fr: "Commande expédiée",
          en: "Order shipped",
        },
        delivered: {
          ar: "تم تسليم طلبك",
          fr: "Commande livrée",
          en: "Order delivered",
        },
        cancelled: {
          ar: "تم إلغاء جزء من طلبك",
          fr: "Commande annulée (en partie)",
          en: "Part of your order was cancelled",
        },
      };
      const title = titles[status]?.[lang] ?? n;
      return {
        ar: { title, body: `طلب رقم ${n} • ${seller}` },
        fr: { title, body: `Commande ${n} • ${seller}` },
        en: { title, body: `Order ${n} • ${seller}` },
      }[lang];
    }

    case "seller_new_order": {
      const total = formatPrice(Number(p.total) || 0, lang);
      const count = str(p.itemsCount);
      return {
        ar: {
          title: "طلب جديد",
          body: `طلب رقم ${n} • ${count} منتج • ${total}`,
        },
        fr: {
          title: "Nouvelle commande",
          body: `Commande ${n} • ${count} article(s) • ${total}`,
        },
        en: {
          title: "New order",
          body: `Order ${n} • ${count} item(s) • ${total}`,
        },
      }[lang];
    }

    case "seller_order_cancelled": {
      const byCustomer = str(p.by) === "customer";
      return {
        ar: {
          title: "تم إلغاء طلب",
          body: `الطلب رقم ${n} ألغاه ${byCustomer ? "الزبون" : "مدير المنصة"}`,
        },
        fr: {
          title: "Commande annulée",
          body: `Commande ${n} annulée par ${
            byCustomer ? "le client" : "l'administrateur"
          }`,
        },
        en: {
          title: "Order cancelled",
          body: `Order ${n} was cancelled by ${
            byCustomer ? "the customer" : "the admin"
          }`,
        },
      }[lang];
    }

    case "stock_low":
      return {
        ar: {
          title: "المخزون منخفض",
          body: `${product}: تبقّى ${str(p.stock)} فقط`,
        },
        fr: {
          title: "Stock faible",
          body: `${product} : plus que ${str(p.stock)}`,
        },
        en: {
          title: "Low stock",
          body: `${product}: only ${str(p.stock)} left`,
        },
      }[lang];

    case "stock_out":
      return {
        ar: { title: "نفد المخزون", body: product },
        fr: { title: "Rupture de stock", body: product },
        en: { title: "Out of stock", body: product },
      }[lang];

    case "seller_new_review": {
      const stars = Math.max(1, Math.min(5, Number(p.rating) || 0));
      const mark = "★".repeat(stars) + "☆".repeat(5 - stars);
      return {
        ar: { title: "تقييم جديد لمنتجك", body: `${product} • ${mark}` },
        fr: { title: "Nouvel avis sur votre produit", body: `${product} • ${mark}` },
        en: { title: "New review on your product", body: `${product} • ${mark}` },
      }[lang];
    }

    case "account_disabled":
      return {
        ar: { title: "تم تعطيل حسابك", body: "تواصل مع الإدارة للاستفسار" },
        fr: {
          title: "Votre compte est désactivé",
          body: "Contactez l'administration",
        },
        en: { title: "Your account was disabled", body: "Contact the admin" },
      }[lang];

    case "account_enabled":
      return {
        ar: { title: "تمت إعادة تفعيل حسابك", body: "يمكنك متابعة البيع" },
        fr: {
          title: "Votre compte est réactivé",
          body: "Vous pouvez de nouveau vendre",
        },
        en: {
          title: "Your account was re-enabled",
          body: "You can sell again",
        },
      }[lang];

    case "email_failed":
      return {
        ar: {
          title: "تعذّر إرسال بريد إلكتروني",
          body: "تحقق من إعدادات البريد (SMTP) في الخادم",
        },
        fr: {
          title: "Échec d'envoi d'un e-mail",
          body: "Vérifiez la configuration SMTP du serveur",
        },
        en: {
          title: "An email could not be sent",
          body: "Check the server's SMTP settings",
        },
      }[lang];

    default:
      return { title: notification.type, body: "" };
  }
}

// "5 minutes ago" in the language of the screen
export function timeAgo(date: string, lang: NotificationLang): string {
  const seconds = Math.round((new Date(date).getTime() - Date.now()) / 1000);
  const formatter = new Intl.RelativeTimeFormat(lang, { numeric: "auto" });

  const steps: [Intl.RelativeTimeFormatUnit, number][] = [
    ["day", 86400],
    ["hour", 3600],
    ["minute", 60],
  ];

  for (const [unit, size] of steps) {
    if (Math.abs(seconds) >= size) {
      return formatter.format(Math.round(seconds / size), unit);
    }
  }
  return formatter.format(0, "second");
}
