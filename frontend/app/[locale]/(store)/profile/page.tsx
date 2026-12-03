"use client";

import { useTranslations } from "next-intl";
import { useQueryClient } from "@tanstack/react-query";
import { LogOut, ShoppingBag } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { useRouter } from "@/i18n/navigation";
import { useAuthStore } from "@/store/authStore";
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
  const logout = useAuthStore((state) => state.logout);

  const handleLogout = () => {
    logout();
    queryClient.clear();
    router.push("/login");
  };

  return (
    <div className="anim-up container mx-auto max-w-2xl space-y-6 px-4 py-10 md:py-14">
      <div className="flex items-center gap-4">
        <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xl font-bold text-primary">
          {user?.name?.charAt(0).toUpperCase()}
        </div>
        <div>
          <h1 className="text-2xl font-bold text-foreground">{t("title")}</h1>
          <p className="text-sm text-muted-foreground">{t("subtitle")}</p>
        </div>
      </div>

      <Link
        href="/profile/orders"
        className="flex items-center justify-between rounded-xl border border-border bg-card p-4 transition-colors hover:border-primary/50"
      >
        <div className="flex items-center gap-3">
          <ShoppingBag className="h-5 w-5 text-primary" />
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
