import { getTranslations } from "next-intl/server";
import { Mail, Phone, MapPin } from "lucide-react";
import { localeAlternates } from "@/lib/seo";

// Uses the texts the footer already has (Footer.*), so no new translations are needed
export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "Footer" });
  return {
    title: t("contact"),
    description: t("about"),
    alternates: localeAlternates(locale, "/contact"),
  };
}

export default async function ContactPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "Footer" });

  const email = t("email");
  const phone = t("phone");

  const items = [
    { icon: Mail, label: email, href: `mailto:${email}`, ltr: true },
    {
      icon: Phone,
      label: phone,
      href: `tel:${phone.replace(/[^\d+]/g, "")}`,
      ltr: true,
    },
    { icon: MapPin, label: t("address"), href: null, ltr: false },
  ];

  return (
    <div className="container mx-auto max-w-2xl px-4 py-10 md:px-6 md:py-16">
      <h1 className="text-2xl font-bold text-foreground md:text-3xl">
        {t("contact")}
      </h1>
      <p className="mt-3 text-sm leading-relaxed text-muted-foreground md:text-base">
        {t("about")}
      </p>

      <ul className="mt-8 flex flex-col gap-3">
        {items.map(({ icon: Icon, label, href, ltr }) => {
          const content = (
            <>
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary/10">
                <Icon className="h-5 w-5 text-primary" aria-hidden="true" />
              </span>
              <span dir={ltr ? "ltr" : undefined} className="font-medium">
                {label}
              </span>
            </>
          );

          return (
            <li key={label}>
              {href ? (
                <a
                  href={href}
                  className="flex items-center gap-4 rounded-2xl border border-border bg-white p-4 transition-colors hover:border-primary/40 hover:bg-primary/5"
                >
                  {content}
                </a>
              ) : (
                <div className="flex items-center gap-4 rounded-2xl border border-border bg-white p-4">
                  {content}
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
