"use client";

import { useTranslations } from "next-intl";
import { AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui/button";

export default function ErrorPage({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const t = useTranslations("ErrorPage");

  return (
    <div className="container mx-auto px-4 py-16 sm:py-24 flex flex-col items-center justify-center text-center">
      <AlertTriangle className="h-16 w-16 sm:h-20 sm:w-20 text-destructive mb-6" />
      <h1 className="text-2xl sm:text-3xl font-bold mb-2">{t("title")}</h1>
      <p className="text-sm sm:text-base text-muted-foreground mb-8 max-w-md">
        {t("description")}
      </p>
      <Button
        onClick={reset}
        className="h-11 px-6 rounded-full bg-primary text-white hover:bg-primary/90"
      >
        {t("retry")}
      </Button>
    </div>
  );
}
