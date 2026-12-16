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
      <div className="anim-up rounded-[28px] bg-peach p-6 md:rounded-[36px] md:p-10">
        <h1 className="text-3xl font-bold text-foreground md:text-5xl">
          {t("contact")}
        </h1>
        <p className="mt-3 max-w-prose text-sm leading-relaxed text-foreground/70 md:text-base">
          {t("about")}
        </p>
      </div>

      <ul className="mt-6 flex flex-col gap-3">
        {items.map(({ icon: Icon, label, href, ltr }) => {
          const content = (
            <>
              <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-peach transition-colors group-hover:bg-primary">
                <Icon className="h-5 w-5 text-primary transition-colors group-hover:text-white" aria-hidden="true" strokeWidth={1.8} />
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
                  className="group flex items-center gap-4 rounded-[22px] bg-white p-4 shadow-card ring-1 ring-black/[0.04] transition-all hover:-translate-y-0.5 hover:shadow-lift"
                >
                  {content}
                </a>
              ) : (
                <div className="group flex items-center gap-4 rounded-[22px] bg-white p-4 shadow-card ring-1 ring-black/[0.04]">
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
