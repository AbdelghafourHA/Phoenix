"use client";

import { useEffect, useState } from "react";
import { usePathname, useRouter } from "@/i18n/navigation";
import { useAuthStore } from "@/store/authStore";
import { useQuery } from "@tanstack/react-query";
import { apiClient } from "@/lib/api-client";
import { Loader2 } from "lucide-react";

// Outside the component: a default written inline would be a NEW array on
// every render and would make the redirect effect run again each time
const DEFAULT_ROLES = ["seller", "super-admin"];

export default function AuthGuard({
  children,
  allowedRoles = DEFAULT_ROLES,
  redirectBack = false,
}: {
  children: React.ReactNode;
  allowedRoles?: string[];
  // true = a guest is sent to /login and comes back to this page afterwards
  redirectBack?: boolean;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const { user, token, setAuth } = useAuthStore();
  const [isMounted, setIsMounted] = useState(false);

  useEffect(() => {
    setIsMounted(true);
  }, []);

  // Ask the server if this session is still valid (user not deleted).
  // If the server answers 401, apiClient logs the user out and redirects to /login.
  const { data: me } = useQuery({
    queryKey: ["auth-me", user?.id],
    queryFn: () => apiClient("/auth/me"),
    enabled: isMounted && !!token && !!user,
    retry: false,
    staleTime: 0,
  });

  // Keep the saved role in sync with the server (e.g. role changed by admin)
  useEffect(() => {
    const serverUser = me?.data?.user;
    if (
      serverUser &&
      token &&
      user &&
      serverUser.id === user.id &&
      serverUser.role !== user.role
    ) {
      setAuth({ ...user, role: serverUser.role }, token);
    }
  }, [me, user, token, setAuth]);

  // A boolean, so the effect below does not re-run when a parent passes a new
  // allowedRoles array (e.g. allowedRoles={["seller"]}) on every render
  const isAllowed = !!user && allowedRoles.includes(user.role);

  useEffect(() => {
    if (!isMounted) return;

    if (!token || !user) {
      router.push(
        redirectBack
          ? `/login?redirect=${encodeURIComponent(pathname)}`
          : "/login"
      );
      return;
    }

    if (!isAllowed) {
      // If user is logged in but doesn't have permission, send to home
      router.push("/");
    }
  }, [user, token, router, isMounted, isAllowed, redirectBack, pathname]);

  if (!isMounted || !token || !user || !isAllowed) {
    return (
      <div className="flex h-screen w-full items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  return <>{children}</>;
}
