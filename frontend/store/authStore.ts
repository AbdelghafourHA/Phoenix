import { create } from "zustand";
import { persist } from "zustand/middleware";

interface User {
  id: string;
  name: string;
  email: string;
  role: string;
  image?: string; // the seller's logo
}

interface AuthState {
  user: User | null;
  token: string | null;
  setAuth: (user: User, token: string) => void;
  // Changes some fields of the logged-in user (e.g. after editing the profile)
  updateUser: (changes: Partial<User>) => void;
  logout: () => void;
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set) => ({
      user: null,
      token: null,
      setAuth: (user, token) => set({ user, token }),
      updateUser: (changes) =>
        set((state) =>
          state.user ? { user: { ...state.user, ...changes } } : state
        ),
      logout: () => set({ user: null, token: null }),
    }),
    { name: "auth-storage" }
  )
);

// If another tab logs in or out, this tab follows (no mixed users)
if (typeof window !== "undefined") {
  window.addEventListener("storage", (e) => {
    if (e.key === "auth-storage") useAuthStore.persist.rehydrate();
  });
}
