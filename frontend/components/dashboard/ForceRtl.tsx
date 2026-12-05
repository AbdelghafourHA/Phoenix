"use client";

import { useLayoutEffect } from "react";
import { DirectionProvider } from "@base-ui/react/direction-provider";

// Dashboards are Arabic-only: force RTL on <html> so portals (menus, dialogs,
// selects, tooltips, mobile sheet) are RTL too, and restore it on leaving.
export default function ForceRtl({ children }: { children: React.ReactNode }) {
  useLayoutEffect(() => {
    const html = document.documentElement;
    const prev = { dir: html.dir, lang: html.lang };
    html.dir = "rtl";
    html.lang = "ar";
    return () => {
      html.dir = prev.dir;
      html.lang = prev.lang;
    };
  }, []);

  return <DirectionProvider direction="rtl">{children}</DirectionProvider>;
}
