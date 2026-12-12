"use client";

import { useLocale, useTranslations } from "next-intl";
import { SidebarTrigger } from "@/components/ui/sidebar";
import NotificationBell from "@/components/shared/NotificationBell";
import LanguageSwitcher from "@/components/layout/LanguageSwitcher";

// The top bar of both dashboards: menu button, title, language and notifications
export default function DashboardHeader({
  variant,
}: {
  variant: "admin" | "seller";
}) {
  const locale = useLocale();
  const t = useTranslations("Dashboard.shell");
  const tc = useTranslations("Dashboard.common");

  return (
    <header className="flex h-16 shrink-0 items-center gap-2 border-b bg-white px-4 md:px-6">
      <SidebarTrigger className="-ms-1" />
      <div className="mx-2 h-4 w-px bg-border" />
      <span
        className={`min-w-0 truncate text-lg font-semibold ${
          variant === "admin" ? "text-destructive" : ""
        }`}
      >
        {variant === "admin" ? t("superAdminPanel") : tc("sellerDashboard")}
      </span>
      <div className="ms-auto flex items-center gap-1">
        <LanguageSwitcher />
        <NotificationBell lang={locale} />
      </div>
    </header>
  );
}
