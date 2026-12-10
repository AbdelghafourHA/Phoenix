import type { QueryClient } from "@tanstack/react-query";
import { apiClient } from "@/lib/api-client";
import { useAuthStore } from "@/store/authStore";

// Logs the person out: first on this screen (at once), then on the server,
// which deletes the session. Always use this instead of store.logout().
export const signOut = async (queryClient?: QueryClient): Promise<void> => {
  useAuthStore.getState().logout();
  queryClient?.clear();

  try {
    await apiClient("/auth/logout", { method: "POST" });
  } catch {
    // Offline or server down: he is logged out on this screen anyway
  }
};
