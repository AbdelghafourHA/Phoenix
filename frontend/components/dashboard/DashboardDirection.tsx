"use client";

import { useLocale } from "next-intl";
import { DirectionProvider } from "@base-ui/react/direction-provider";

// The dashboards follow the language of the page (ar / fr / en). The <html dir>
// is already set by the locale layout; this tells the menus, selects and tooltips
// (which open in portals) to use the same direction.
export default function DashboardDirection({
  children,
}: {
  children: React.ReactNode;
}) {
  const locale = useLocale();

  return (
    <DirectionProvider direction={locale === "ar" ? "rtl" : "ltr"}>
      {children}
    </DirectionProvider>
  );
}
