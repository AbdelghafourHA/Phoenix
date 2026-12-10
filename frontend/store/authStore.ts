import { create } from "zustand";
import { persist } from "zustand/middleware";

interface User {
  id: string;
  name: string;
  email: string;
  role: string;
  image?: string; // the seller's logo
  // false = the email was not confirmed yet (only new customers)
  emailVerified?: boolean;
}

// The login itself (the session) lives in an HttpOnly cookie that JavaScript
// cannot read. This store only remembers WHO is logged in, to draw the
// interface (name, role, menu). The server decides what is allowed.
interface AuthState {
  user: User | null;
  setAuth: (user: User) => void;
  // Changes some fields of the logged-in user (e.g. after editing the profile)
  updateUser: (changes: Partial<User>) => void;
  // Clears the local state only. Use signOut() from "@/lib/auth" to log out
  // (it also ends the session on the server).
  logout: () => void;
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set) => ({
      user: null,
      setAuth: (user) => set({ user }),
      updateUser: (changes) =>
        set((state) =>
          state.user ? { user: { ...state.user, ...changes } } : state
        ),
      logout: () => set({ user: null }),
    }),
    {
      name: "auth-storage",
      // Version 2: no token is stored in the browser any more. The old saved
      // data (with its token) is thrown away, and the person logs in once more.
      version: 2,
      migrate: () => ({ user: null }),
      partialize: (state) => ({ user: state.user }),
    }
  )
);

// If another tab logs in or out, this tab follows (no mixed users)
if (typeof window !== "undefined") {
  window.addEventListener("storage", (e) => {
    if (e.key === "auth-storage") useAuthStore.persist.rehydrate();
  });
}
