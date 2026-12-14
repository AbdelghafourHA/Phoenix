import { useTranslations } from "next-intl";
import AccountForms from "@/components/shared/AccountForms";
import TwoFactorSettings from "@/components/dashboard/TwoFactorSettings";

export default function AdminSettingsPage() {
  const t = useTranslations("Dashboard.adminSettings");
  const tc = useTranslations("Dashboard.common");
  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-foreground">{tc("settings")}</h1>
        <p className="text-sm text-muted-foreground">
          {t("description")}
        </p>
      </div>

      <AccountForms />

      <TwoFactorSettings />
    </div>
  );
}
