"use client";

import { Link } from "@/i18n/navigation";
import Image from "next/image";
import { Mail, Phone, MapPin } from "lucide-react";
import { useTranslations } from "next-intl";
import Reveal from "@/components/shared/Reveal";

export default function Footer() {
  const t = useTranslations("Footer");
  const currentYear = new Date().getFullYear();

  return (
    <Reveal variant="fade">
      <footer className="bg-secondary/30 border-t border-border mt-16">
        <div className="container mx-auto px-4 md:px-6 py-12 md:py-16">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-10 md:gap-8">
            {/* Brand Column */}
            <div className="flex flex-col gap-4">
              <Link href="/" className="flex items-center">
                <Image
                  src="/phoenix.png"
                  alt="Phoenix Mall"
                  width={160}
                  height={50}
                  className="h-16 md:h-20 w-auto object-contain"
                />
              </Link>
              <p className="text-muted-foreground text-sm leading-relaxed max-w-xs">
                {t("about")}
              </p>
            </div>

            {/* Quick Links */}
            <div className="flex flex-col gap-4">
              <h3 className="font-bold text-lg text-foreground">
                {t("quickLinks")}
              </h3>
              <nav className="flex flex-col gap-2">
                <Link
                  href="/"
                  className="text-sm text-muted-foreground hover:text-primary transition-colors w-fit"
                >
                  {t("home")}
                </Link>
                <Link
                  href="/products"
                  className="text-sm text-muted-foreground hover:text-primary transition-colors w-fit"
                >
                  {t("products")}
                </Link>
                <Link
                  href="/sellers"
                  className="text-sm text-muted-foreground hover:text-primary transition-colors w-fit"
                >
                  {t("sellers")}
                </Link>
                <Link
                  href="/contact"
                  className="text-sm text-muted-foreground hover:text-primary transition-colors w-fit"
                >
                  {t("contact")}
                </Link>
              </nav>
            </div>

            {/* Contact Info */}
            <div className="flex flex-col gap-4">
              <h3 className="font-bold text-lg text-foreground">
                {t("contactUs")}
              </h3>
              <div className="flex flex-col gap-3 text-sm text-muted-foreground">
                <div className="flex items-center gap-3">
                  <Mail className="h-4 w-4 text-primary" />
                  <span>{t("email")}</span>
                </div>
                <div className="flex items-center gap-3">
                  <Phone className="h-4 w-4 text-primary" />
                  <span dir="ltr">{t("phone")}</span>
                </div>
                <div className="flex items-center gap-3">
                  <MapPin className="h-4 w-4 text-primary" />
                  <span>{t("address")}</span>
                </div>
              </div>
            </div>
          </div>

          <div className="border-t border-border mt-10 pt-6 flex flex-col md:flex-row items-center justify-between gap-4">
            <p className="text-xs text-muted-foreground">
              © {currentYear} {t("rights")}
            </p>
            <nav
              aria-label={t("legal")}
              className="flex flex-wrap items-center justify-center gap-x-4 gap-y-2 text-xs text-muted-foreground"
            >
              {(["terms", "privacy", "returns", "delivery"] as const).map(
                (page) => (
                  <Link
                    key={page}
                    href={`/${page}`}
                    className="hover:text-primary transition-colors"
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
