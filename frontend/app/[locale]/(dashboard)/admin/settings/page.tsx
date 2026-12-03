import AccountForms from "@/components/shared/AccountForms";

export default function AdminSettingsPage() {
  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-foreground">الإعدادات</h1>
        <p className="text-sm text-muted-foreground">
          عدّل اسم حسابك وغيّر كلمة المرور.
        </p>
      </div>

      <AccountForms />
    </div>
  );
}
