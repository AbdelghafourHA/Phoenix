"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { useMutation, useQuery } from "@tanstack/react-query";
import { MailWarning, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { apiClient } from "@/lib/api-client";
import { useAuthStore } from "@/store/authStore";

// Shown to a customer who has not confirmed his email yet.
// He can keep shopping: the banner only asks him to confirm.
export default function VerifyEmailBanner() {
  const t = useTranslations("Auth");
  const user = useAuthStore((state) => state.user);
  const updateUser = useAuthStore((state) => state.updateUser);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  const needsCheck =
    mounted && !!user && user.role === "customer" && user.emailVerified === false;

  // He may have confirmed on another device: ask the server before nagging
  const { data: me } = useQuery({
    queryKey: ["auth-me", user?.id],
    queryFn: () => apiClient("/auth/me"),
    enabled: needsCheck,
    retry: false,
    staleTime: 60_000,
  });

  useEffect(() => {
    if (me?.data?.user?.emailVerified === true && needsCheck) {
      updateUser({ emailVerified: true });
    }
  }, [me, needsCheck, updateUser]);

  const resend = useMutation({
    mutationFn: () => apiClient("/auth/resend-verification", { method: "POST" }),
    onSuccess: (res) => {
      if (res?.data?.alreadyVerified) updateUser({ emailVerified: true });
      else toast.success(t("bannerSent"));
    },
    onError: (error: Error) => toast.error(error.message),
  });

  if (!needsCheck || !user) return null;

  return (
    <div
      role="status"
      className="border-b border-amber-200/70 bg-linear-to-r from-amber-50 via-peach to-amber-50 text-amber-900"
    >
      <div className="container mx-auto flex flex-wrap items-center justify-center gap-x-4 gap-y-2 px-4 py-2.5 text-sm md:px-6">
        <span className="flex items-center gap-2">
          <MailWarning className="h-4 w-4 shrink-0" />
          {t("bannerText", { email: user.email })}
        </span>
        <button
          type="button"
          onClick={() => resend.mutate()}
          disabled={resend.isPending || resend.isSuccess}
          className="inline-flex cursor-pointer items-center gap-1.5 font-bold underline underline-offset-2 hover:no-underline disabled:cursor-default disabled:no-underline disabled:opacity-60"
        >
          {resend.isPending && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
          {resend.isSuccess ? t("bannerSentShort") : t("bannerResend")}
        </button>
      </div>
    </div>
  );
}
