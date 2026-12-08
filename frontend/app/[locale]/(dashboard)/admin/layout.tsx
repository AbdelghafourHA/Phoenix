import {
  SidebarProvider,
  SidebarTrigger,
  SidebarInset,
} from "@/components/ui/sidebar";
import { AdminSidebar } from "@/components/admin-sidebar";
import AuthGuard from "@/components/dashboard/AuthGuard";
import NotificationBell from "@/components/shared/NotificationBell";

export default function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <AuthGuard allowedRoles={["super-admin"]}>
      <SidebarProvider dir="rtl">
        <AdminSidebar />
        <SidebarInset className="bg-secondary/10">
          <header className="flex h-16 shrink-0 items-center gap-2 border-b bg-white px-4 md:px-6">
            <SidebarTrigger className="-ml-1 rtl:ml-0 rtl:-mr-1" />
            <div className="h-4 w-px bg-border mx-2" />
            <span className="font-semibold text-lg text-destructive">
              لوحة الإدارة العليا
            </span>
            <div className="ms-auto">
              <NotificationBell lang="ar" />
            </div>
          </header>
          <div className="min-w-0 flex-1 overflow-auto p-4 md:p-6 lg:p-8">
            {children}
          </div>
        </SidebarInset>
      </SidebarProvider>
    </AuthGuard>
  );
}
