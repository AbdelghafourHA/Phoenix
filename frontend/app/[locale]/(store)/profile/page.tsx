"use client";

import { useTranslations } from "next-intl";
import { useQueryClient } from "@tanstack/react-query";
import { LogOut, ShoppingBag } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { useRouter } from "@/i18n/navigation";
import { useAuthStore } from "@/store/authStore";
import { signOut } from "@/lib/auth";
import AuthGuard from "@/components/dashboard/AuthGuard";
import AccountForms from "@/components/shared/AccountForms";
import { Button } from "@/components/ui/button";

export default function ProfilePage() {
  // Only customers: sellers and the admin have their own dashboards
  return (
    <AuthGuard allowedRoles={["customer"]}>
      <ProfileContent />
    </AuthGuard>
  );
}

function ProfileContent() {
  const t = useTranslations("Profile");
  const router = useRouter();
  const queryClient = useQueryClient();
  const user = useAuthStore((state) => state.user);

  const handleLogout = async () => {
    await signOut(queryClient);
    router.push("/login");
  };

  return (
    <div className="anim-up container mx-auto max-w-2xl space-y-6 px-4 py-10 md:py-14">
      <div className="flex items-center gap-4">
        <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full bg-peach text-2xl font-bold text-primary ring-4 ring-white shadow-card">
          {user?.name?.charAt(0).toUpperCase()}
        </div>
        <div>
          <h1 className="text-3xl font-bold text-foreground">{t("title")}</h1>
          <p className="text-sm text-muted-foreground">{t("subtitle")}</p>
        </div>
      </div>

      <Link
        href="/profile/orders"
        className="group flex items-center justify-between rounded-[22px] bg-white p-4 shadow-card ring-1 ring-black/[0.04] transition-all hover:-translate-y-0.5 hover:shadow-lift"
      >
        <div className="flex items-center gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-full bg-peach"><ShoppingBag className="h-5 w-5 text-primary" strokeWidth={1.8} /></span>
          <span className="font-medium">{t("myOrders")}</span>
        </div>
        <span className="text-primary">→</span>
      </Link>

      <AccountForms />

      <Button
        type="button"
        variant="ghost"
        onClick={handleLogout}
        className="rounded-full text-destructive hover:text-destructive"
      >
        <LogOut className="h-4 w-4" />
        {t("logout")}
      </Button>
    </div>
  );
}
