import { create } from "zustand";

/** Roles that may sign in here. The server checks every request again. */
export const isBackofficeRole = (role: string | undefined): boolean =>
  role === "legal_officer" || isAdministrator(role);
export const isAdministrator = (role: string | undefined): boolean =>
  role === "admin" || role === "superadmin";
/** Legal texts and values are for legal officers and superadmins only (ADR-080). */
export const mayManageLegal = (role: string | undefined): boolean =>
  role === "legal_officer" || role === "superadmin";
export const startPage = (role: string | undefined): string =>
  isAdministrator(role) ? "/translations" : "/legal";

export interface User {
  id: string;
  username: string;
  displayName?: string;
  email: string;
  role?: string;
}

interface AuthState {
  isAuthenticated: boolean;
  user: User | null;
  signIn: (user: User) => void;
  signOut: () => void;
  updateUser: (user: User) => void;
}

export const useAuthStore = create<AuthState>()((set) => ({
  isAuthenticated: false,
  user: null,
  signIn: (user) => {
    set({ isAuthenticated: true, user });
  },
  signOut: () => {
    set({ isAuthenticated: false, user: null });
  },
  updateUser: (user) => {
    set({ user });
  },
}));
