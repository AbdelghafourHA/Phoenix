"use client";

import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { CheckCircle2, Loader2, XCircle } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { Link } from "@/i18n/navigation";
import { apiClient } from "@/lib/api-client";
import { useAuthStore } from "@/store/authStore";
import { buttonVariants } from "@/components/ui/button";
import {
  Card,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

type Stage = "working" | "done" | "failed";

export default function VerifyEmailPage() {
  const t = useTranslations("Auth");
  const queryClient = useQueryClient();
  const updateUser = useAuthStore((state) => state.updateUser);
  const [stage, setStage] = useState<Stage>("working");
  // The link works ONCE. React may run the effect twice in development: this
  // makes sure the request is sent a single time.
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;

    const token = new URLSearchParams(window.location.search).get("token");
    // Remove the secret from the address bar (history, "Referer" header)
    window.history.replaceState(null, "", window.location.pathname);

    if (!token) {
      setStage("failed");
      return;
    }

    apiClient("/auth/verify-email", {
      method: "POST",
      body: JSON.stringify({ token }),
    })
      .then(() => {
        // If he is logged in here, the banner disappears at once
        const current = useAuthStore.getState().user;
        if (current) updateUser({ emailVerified: true });
        queryClient.invalidateQueries({ queryKey: ["auth-me"] });
        setStage("done");
      })
      .catch(() => setStage("failed"));
  }, [queryClient, updateUser]);

  return (
    <div className="flex-1 flex items-center justify-center min-h-[80vh] px-4 py-12">
      <Card className="anim-up w-full max-w-md rounded-[28px] border-0 bg-white py-3 shadow-lift ring-1 ring-black/[0.04] sm:rounded-[32px] [&_[data-slot=input]]:h-12 [&_[data-slot=input]]:rounded-xl [&_[data-slot=input]]:border-transparent [&_[data-slot=input]]:bg-secondary [&_[data-slot=input]]:px-4 [&_[data-slot=input]]:text-base [&_[data-slot=input]:focus-visible]:border-primary [&_[data-slot=input]:focus-visible]:bg-white [&_[data-slot=input]:focus-visible]:ring-4 [&_[data-slot=input]:focus-visible]:ring-primary/15">
        <CardHeader className="space-y-1 text-center">
          <div className="flex justify-center mb-4">
            <div
              className={`p-4 rounded-full ${
                stage === "failed" ? "bg-destructive/10" : "bg-peach"
              }`}
            >
              {stage === "working" && (
                <Loader2 className="h-8 w-8 animate-spin text-primary" />
              )}
              {stage === "done" && (
                <CheckCircle2 className="h-8 w-8 text-primary" />
              )}
              {stage === "failed" && (
                <XCircle className="h-8 w-8 text-destructive" />
              )}
            </div>
          </div>
          <CardTitle className="text-2xl font-bold sm:text-3xl">
            {stage === "working" && t("verifyWorking")}
            {stage === "done" && t("verifyDoneTitle")}
            {stage === "failed" && t("verifyFailedTitle")}
          </CardTitle>
          <CardDescription>
            {stage === "done" && t("verifyDoneText")}
            {stage === "failed" && t("verifyFailedText")}
          </CardDescription>
        </CardHeader>

        {stage !== "working" && (
          <CardFooter className="flex justify-center pb-6">
            <Link
              href={stage === "done" ? "/" : "/login"}
              className={buttonVariants({ className: "h-12 rounded-full px-8 font-bold shadow-flame active:scale-95" })}
            >
              {stage === "done" ? t("goHome") : t("goLogin")}
            </Link>
          </CardFooter>
        )}
      </Card>
    </div>
  );
}
