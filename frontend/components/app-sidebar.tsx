"use client";

import { useLocale, useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import Image from "next/image";
import { usePathname, useRouter } from "@/i18n/navigation";
import { useAuthStore } from "@/store/authStore";
import { signOut } from "@/lib/auth";
import { useQueryClient } from "@tanstack/react-query";
import { usePendingOrdersCount } from "@/hooks/use-pending-orders-count";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "@/components/ui/sidebar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import {
  LayoutDashboard,
  Package,
  ShoppingCart,
  Truck,
  Settings,
  LogOut,
  ChevronsUpDown,
  X,
} from "lucide-react";

export function AppSidebar() {
  const t = useTranslations("Dashboard.shell");
  const tc = useTranslations("Dashboard.common");
  const locale = useLocale();
  const pathname = usePathname();
  const router = useRouter();
  const user = useAuthStore((state) => state.user);
  const queryClient = useQueryClient();
  const { isMobile, setOpenMobile } = useSidebar();
  const pendingCount = usePendingOrdersCount();

  const items = [
    { title: tc("overview"), url: "/seller", icon: LayoutDashboard },
    { title: tc("products"), url: "/seller/products", icon: Package },
    { title: tc("orders"), url: "/seller/orders", icon: ShoppingCart },
    { title: tc("delivery"), url: "/seller/delivery", icon: Truck },
    { title: tc("settings"), url: "/seller/settings", icon: Settings },
  ];

  const handleLogout = async () => {
    // Ends the session on the server too, and clears this screen at once
    await signOut(queryClient);
    router.push("/login");
  };

  const handleLinkClick = () => {
    if (isMobile) {
      setOpenMobile(false);
    }
  };

  return (
    <Sidebar collapsible="icon" side={locale === "ar" ? "right" : "left"}>
      {/* Header: Logo & Mobile Close Button */}
      <SidebarHeader className="border-b border-border/50 p-2 group-data-[collapsible=icon]:p-0">
        <div className="flex items-center justify-between w-full group-data-[collapsible=icon]:justify-center gap-2">
          {/* Logo */}
          <Link
            href="/"
            onClick={handleLinkClick}
            className="flex items-center gap-3 p-2 hover:bg-secondary/50 rounded-md transition-colors group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:p-0 group-data-[collapsible=icon]:gap-0 flex-1 group-data-[collapsible=icon]:flex-none"
          >
            <div className="flex aspect-square size-10 items-center justify-center rounded-lg bg-primary text-primary-foreground shadow-sm shrink-0">
              <Image
                src="/phoenix_no_text.png"
                alt="Phoenix Mall"
                width={24}
                height={24}
                className="h-6 w-auto object-contain brightness-0 invert"
              />
            </div>
            <div className="grid flex-1 text-start text-sm leading-tight group-data-[collapsible=icon]:hidden">
              <span className="truncate font-bold text-lg text-primary">
                Phoenix Mall
              </span>
              <span className="truncate text-xs text-muted-foreground">
                {tc("sellerDashboard")}
              </span>
            </div>
          </Link>

          {/* Mobile Close Button */}
          {isMobile && (
            <button
              onClick={() => setOpenMobile(false)}
              className="p-2 rounded-md hover:bg-secondary text-muted-foreground transition-colors shrink-0"
              aria-label={tc("close")}
            >
              <X className="h-5 w-5" />
            </button>
          )}
        </div>
      </SidebarHeader>

      {/* Content: Navigation */}
      <SidebarContent className="px-2 py-4">
        <SidebarGroup>
          <SidebarGroupLabel className="group-data-[collapsible=icon]:hidden text-sm mb-2 px-2">
            {t("storeManagement")}
          </SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu className="gap-1">
              {items.map((item) => (
                <SidebarMenuItem key={item.title}>
                  <SidebarMenuButton
                    render={<Link href={item.url} onClick={handleLinkClick} />}
                    isActive={pathname === item.url}
                    tooltip={item.title}
                    className={`h-12 transition-all ${
                      pathname === item.url
                        ? "bg-primary/10 text-primary font-semibold hover:bg-primary/15 hover:text-primary"
                        : "text-muted-foreground hover:bg-secondary hover:text-foreground"
                    }`}
                  >
                    <item.icon
                      className={`h-5 w-5 shrink-0 ${
                        pathname === item.url ? "text-primary" : ""
                      }`}
                    />
                    <span className="text-base group-data-[collapsible=icon]:hidden">
                      {item.title}
                    </span>
                    {item.url === "/seller/orders" && pendingCount > 0 && (
                      <span className="ms-auto flex h-5 min-w-5 items-center justify-center rounded-full bg-destructive px-1.5 text-xs font-bold text-white group-data-[collapsible=icon]:hidden">
                        {pendingCount > 99 ? "99+" : pendingCount}
                      </span>
                    )}
                  </SidebarMenuButton>
                </SidebarMenuItem>
              ))}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>

      {/* Footer: User Profile & Logout */}
      <SidebarFooter className="border-t border-border/50 p-2">
        <SidebarMenu>
          <SidebarMenuItem>
            <DropdownMenu>
              <DropdownMenuTrigger
                render={
                  <SidebarMenuButton
                    size="lg"
                    className="data-[state=open]:bg-sidebar-accent data-[state=open]:text-sidebar-accent-foreground h-16 hover:bg-secondary transition-colors"
                  />
                }
              >
                <Avatar className="h-10 w-10 rounded-lg shadow-sm border border-border shrink-0">
                  {user?.image && (
                    <AvatarImage
                      src={user.image}
                      alt=""
                      className="rounded-lg object-cover"
                    />
                  )}
                  <AvatarFallback className="rounded-lg bg-primary text-primary-foreground font-bold">
                    {user?.name?.charAt(0).toUpperCase() || "S"}
                  </AvatarFallback>
                </Avatar>
                <div className="grid flex-1 text-start text-sm leading-tight group-data-[collapsible=icon]:hidden">
                  <span className="truncate font-semibold">
                    {user?.name || tc("seller")}
                  </span>
                  <span className="truncate text-xs text-muted-foreground">
                    {user?.email}
                  </span>
                </div>
                <ChevronsUpDown className="ms-auto size-4 text-muted-foreground group-data-[collapsible=icon]:hidden shrink-0" />
              </DropdownMenuTrigger>
              <DropdownMenuContent
                className="min-w-56 rounded-lg"
                side="bottom"
                align="end"
                sideOffset={4}
              >
                <DropdownMenuItem
                  onClick={handleLogout}
                  className="text-destructive cursor-pointer h-10 font-medium"
                >
                  <LogOut className="me-2 h-4 w-4" />
                  {tc("logout")}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>
    </Sidebar>
  );
}
