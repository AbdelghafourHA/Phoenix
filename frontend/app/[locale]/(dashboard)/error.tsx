"use client";

import { useTranslations } from "next-intl";
import { AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui/button";

// Shown when a dashboard page crashes
export default function DashboardError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const t = useTranslations("Dashboard.shell");
  const tc = useTranslations("Dashboard.common");
  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center px-4 text-center">
      <AlertTriangle className="mb-4 h-14 w-14 text-destructive" />
      <h1 className="mb-2 text-2xl font-bold">{t("errorTitle")}</h1>
      <p className="mb-6 max-w-md text-sm text-muted-foreground">
        {t("errorBody")}
      </p>
      <Button onClick={reset}>{tc("retry")}</Button>
    </div>
  );
}
