"use client";

import { AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui/button";

// Shown when a dashboard page crashes (dashboards are Arabic only)
export default function DashboardError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div
      dir="rtl"
      className="flex min-h-[60vh] flex-col items-center justify-center px-4 text-center"
    >
      <AlertTriangle className="mb-4 h-14 w-14 text-destructive" />
      <h1 className="mb-2 text-2xl font-bold">حدث خطأ غير متوقع</h1>
      <p className="mb-6 max-w-md text-sm text-muted-foreground">
        تعذّر عرض هذه الصفحة. حاول مرة أخرى، وإذا استمرت المشكلة فأعد تحميل
        الصفحة.
      </p>
      <Button onClick={reset}>إعادة المحاولة</Button>
    </div>
  );
}
