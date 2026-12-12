import { SidebarProvider, SidebarInset } from "@/components/ui/sidebar";
import { AdminSidebar } from "@/components/admin-sidebar";
import AuthGuard from "@/components/dashboard/AuthGuard";
import DashboardHeader from "@/components/dashboard/DashboardHeader";

export default function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <AuthGuard allowedRoles={["super-admin"]}>
      <SidebarProvider>
        <AdminSidebar />
        <SidebarInset className="bg-secondary/10">
          <DashboardHeader variant="admin" />
          <div className="min-w-0 flex-1 overflow-auto p-4 md:p-6 lg:p-8">
            {children}
          </div>
        </SidebarInset>
      </SidebarProvider>
    </AuthGuard>
  );
}
