import { SidebarProvider, SidebarInset } from "@/components/ui/sidebar";
import { AppSidebar } from "@/components/app-sidebar";
import AuthGuard from "@/components/dashboard/AuthGuard";
import DashboardHeader from "@/components/dashboard/DashboardHeader";

export default function SellerLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    // Restrict this layout to Sellers only (and Super Admins if you want them to see it)
    <AuthGuard allowedRoles={["seller", "super-admin"]}>
      <SidebarProvider>
        <AppSidebar />
        <SidebarInset className="bg-secondary/10">
          <DashboardHeader variant="seller" />
          <div className="min-w-0 flex-1 overflow-auto p-4 md:p-6 lg:p-8">
            {children}
          </div>
        </SidebarInset>
      </SidebarProvider>
    </AuthGuard>
  );
}
