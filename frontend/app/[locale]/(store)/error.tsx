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
      <span className="mb-6 flex h-24 w-24 items-center justify-center rounded-full bg-destructive/10 text-destructive sm:h-28 sm:w-28">
        <AlertTriangle className="h-11 w-11 sm:h-12 sm:w-12" strokeWidth={1.6} />
      </span>
      <h1 className="text-3xl sm:text-4xl font-bold mb-2">{t("title")}</h1>
      <p className="text-sm sm:text-base text-muted-foreground mb-8 max-w-md">
        {t("description")}
      </p>
      <Button
        onClick={reset}
        className="h-11 px-6 rounded-full bg-primary text-white shadow-flame hover:bg-primary/90 active:scale-95"
      >
        {t("retry")}
      </Button>
    </div>
  );
}
