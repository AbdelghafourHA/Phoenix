"use client";

import { Link } from "@/i18n/navigation";
import Image from "next/image";
import { Mail, Phone, MapPin } from "lucide-react";
import { useTranslations } from "next-intl";
import Reveal from "@/components/shared/Reveal";

const linkClass =
  "w-fit text-sm text-white/60 transition-colors hover:text-white focus-visible:outline-none focus-visible:text-white";

const iconBubble =
  "flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/10 text-amber";

export default function Footer() {
  const t = useTranslations("Footer");
  const currentYear = new Date().getFullYear();

  return (
    <Reveal variant="fade">
      <footer className="mt-10 rounded-t-[32px] bg-night text-white md:mt-16 md:rounded-t-[48px]">
        <div className="container mx-auto px-5 py-12 md:px-6 md:py-20">
          <div className="grid grid-cols-1 gap-10 md:grid-cols-12 md:gap-8">
            {/* Brand Column */}
            <div className="flex flex-col gap-5 md:col-span-5">
              <Link href="/" className="flex w-fit items-center gap-3">
                <Image
                  src="/phoenix_no_text.png"
                  alt="Phoenix Mall"
                  width={160}
                  height={50}
                  className="h-14 w-auto object-contain md:h-16"
                />
                <span className="text-2xl font-bold tracking-tight md:text-3xl">
                  Phoenix Mall
                </span>
              </Link>
              <p className="max-w-sm text-sm leading-relaxed text-white/60">
                {t("about")}
              </p>
            </div>

            {/* Quick Links */}
            <div className="flex flex-col gap-4 md:col-span-3">
              <h3 className="text-base font-semibold text-white">
                {t("quickLinks")}
              </h3>
              <nav className="flex flex-col gap-3">
                <Link href="/" className={linkClass}>
                  {t("home")}
                </Link>
                <Link href="/products" className={linkClass}>
                  {t("products")}
                </Link>
                <Link href="/sellers" className={linkClass}>
                  {t("sellers")}
                </Link>
                <Link href="/contact" className={linkClass}>
                  {t("contact")}
                </Link>
              </nav>
            </div>

            {/* Contact Info */}
            <div className="flex flex-col gap-4 md:col-span-4">
              <h3 className="text-base font-semibold text-white">
                {t("contactUs")}
              </h3>
              <div className="flex flex-col gap-3.5 text-sm text-white/70">
                <div className="flex items-center gap-3">
                  <span className={iconBubble}>
                    <Mail className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <span>{t("email")}</span>
                </div>
                <div className="flex items-center gap-3">
                  <span className={iconBubble}>
                    <Phone className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <span dir="ltr">{t("phone")}</span>
                </div>
                <div className="flex items-center gap-3">
                  <span className={iconBubble}>
                    <MapPin className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <span>{t("address")}</span>
                </div>
              </div>
            </div>
          </div>

          <div className="mt-12 flex flex-col items-center justify-between gap-4 border-t border-white/10 pt-6 md:flex-row">
            <p className="text-xs text-white/50">
              © {currentYear} {t("rights")}
            </p>
            <nav
              aria-label={t("legal")}
              className="flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-xs text-white/50"
            >
              {(["terms", "privacy", "returns", "delivery"] as const).map(
                (page) => (
                  <Link
                    key={page}
                    href={`/${page}`}
                    className="transition-colors hover:text-white"
                  >
                    {t(page)}
                  </Link>
                )
              )}
            </nav>
          </div>
        </div>
      </footer>
    </Reveal>
  );
}
