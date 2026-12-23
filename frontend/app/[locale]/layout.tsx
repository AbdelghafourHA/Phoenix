import type { Metadata, Viewport } from "next";
import { Readex_Pro } from "next/font/google";
import "../globals.css";
import Providers from "../providers";
import { NextIntlClientProvider } from "next-intl";
import {
  getMessages,
  getTranslations,
  setRequestLocale,
} from "next-intl/server";
import { routing } from "@/i18n/routing";
import { notFound } from "next/navigation";
import { TooltipProvider } from "@/components/ui/tooltip";
import { SITE_URL, SITE_NAME, IS_INDEXABLE } from "@/lib/seo";

// ONE modern family for the three languages: Arabic, French and English share
// the same weights and proportions, so the site looks the same in each.
const readex = Readex_Pro({
  variable: "--font-readex",
  subsets: ["arabic", "latin"],
  display: "swap",
});

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "Metadata" });

  return {
    metadataBase: new URL(SITE_URL),
    title: {
      default: t("title"),
      template: `%s | ${SITE_NAME}`,
    },
    description: t("description"),
    keywords: t("keywords"),
    applicationName: SITE_NAME,
    // A test copy (localhost, *.vercel.app) must stay out of Google
    // (see lib/seo.ts). Pages that set their own robots keep theirs.
    ...(IS_INDEXABLE ? {} : { robots: { index: false, follow: false } }),
    openGraph: {
      title: t("title"),
      images: [
        { url: "/phoenix.png", width: 764, height: 784, alt: SITE_NAME },
      ],
      description: t("description"),
      type: "website",
      locale: locale === "ar" ? "ar_DZ" : locale === "fr" ? "fr_FR" : "en_US",
      siteName: SITE_NAME,
    },
    // The same card when a link is shared on X / Twitter
    twitter: {
      card: "summary",
      title: t("title"),
      description: t("description"),
      images: ["/phoenix.png"],
    },
  };
}

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#E25E0E",
  colorScheme: "light",
};

export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }));
}

export default async function LocaleLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;

  if (!routing.locales.includes(locale as any)) {
    notFound();
  }

  setRequestLocale(locale);

  const messages = await getMessages();
  const dir = locale === "ar" ? "rtl" : "ltr";

  return (
    <html
      lang={locale}
      dir={dir}
      className={`${readex.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col bg-background text-foreground font-sans text-base">
        <NextIntlClientProvider messages={messages}>
          <TooltipProvider>
            <Providers>{children}</Providers>
          </TooltipProvider>
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
