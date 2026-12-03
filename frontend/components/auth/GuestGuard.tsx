"use client";

import { useEffect, useState } from "react";
import { useRouter } from "@/i18n/navigation";
import { useAuthStore } from "@/store/authStore";
import { getSafeRedirect } from "@/lib/redirect";
import { Loader2 } from "lucide-react";

export default function GuestGuard({
  children,
}: {
  children: React.ReactNode;
}) {
  const router = useRouter();
  const { user, token } = useAuthStore();
  const [isMounted, setIsMounted] = useState(false);

  // Wait for hydration
  useEffect(() => {
    setIsMounted(true);
  }, []);

  useEffect(() => {
    if (!isMounted) return;

    // If user is already logged in, redirect them away from login/register
    if (token && user) {
      if (user.role === "super-admin") {
        router.push("/admin");
      } else if (user.role === "seller") {
        router.push("/seller");
      } else {
        // A customer goes back to the page that sent him to the login
        // (e.g. /checkout), otherwise to the home page
        const back = getSafeRedirect(
          new URLSearchParams(window.location.search).get("redirect")
        );
        router.push(back ?? "/");
      }
    }
  }, [user, token, router, isMounted]);

  // If not mounted yet, or if user is logged in (waiting for redirect), show a loader
  if (!isMounted || (token && user)) {
    return (
      <div className="flex h-screen w-full items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  return <>{children}</>;
}
