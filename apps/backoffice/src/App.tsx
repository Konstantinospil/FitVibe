import type React from "react";
import { useEffect, useState } from "react";
import { BrowserRouter, Routes, Route, Navigate, Outlet } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import Login from "./pages/Login";
import { useBackofficeLocale, useUiText } from "./i18n/ui";
import TranslationsPage from "./pages/Translations";
import LegalPage from "./pages/Legal";
import MessagesPage from "./pages/Messages";
import AuditLogsPage from "./pages/AuditLogs";
import SettingsPage from "./pages/Settings";
import MeasurementsPage from "./pages/Measurements";
import ExercisesPage from "./pages/Exercises";
import UsersPage from "./pages/Users";
import ContentReportsV2 from "./pages/ContentReports_v2";
import PrivilegeManagementPage from "./pages/PrivilegeManagement";
import Layout from "./components/Layout";
import {
  isAdministrator,
  isBackofficeRole,
  mayManageLegal,
  startPage,
  useAuthStore,
} from "./store/auth.store";
import { useThemeStore } from "./store/theme.store";
import { apiClient, authApi } from "./services/api";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      refetchOnWindowFocus: false,
      retry: 1,
    },
  },
});

const ProtectedRoute: React.FC<{ children: React.ReactNode; isInitializing: boolean }> = ({
  children,
  isInitializing,
}) => {
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);
  const user = useAuthStore((state) => state.user);
  const t = useUiText();

  // Show loading state while initializing to prevent premature redirects
  if (isInitializing) {
    return (
      <div
        style={{
          display: "flex",
          justifyContent: "center",
          alignItems: "center",
          minHeight: "100vh",
        }}
      >
        {t("common.loading")}
      </div>
    );
  }

  if (!isAuthenticated || !user) {
    return <Navigate to="/login" replace />;
  }

  if (!isBackofficeRole(user.role)) {
    return <Navigate to="/login" replace />;
  }

  return <>{children}</>;
};

/** Shows a page only to roles that may use it, and the role's own start page otherwise. */
const RoleRoute: React.FC<{ allows: (role: string | undefined) => boolean }> = ({ allows }) => {
  const role = useAuthStore((state) => state.user?.role);
  return allows(role) ? <Outlet /> : <Navigate to={startPage(role)} replace />;
};

const StartPage: React.FC = () => (
  <Navigate to={startPage(useAuthStore((state) => state.user?.role))} replace />
);

const App: React.FC = () => {
  const locale = useBackofficeLocale();
  const signIn = useAuthStore((state) => state.signIn);
  const theme = useThemeStore((state) => state.theme);
  const [isInitializing, setIsInitializing] = useState(true);

  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);

  // Apply theme on mount
  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
  }, [theme]);

  // Restore authentication state on page load
  useEffect(() => {
    let cancelled = false;

    const restoreSession = async () => {
      try {
        // Warm up the CSRF token alongside the session check, not before it:
        // the session check is a GET, which never needs the token (mutations
        // fetch their own), and waiting for it put a whole round trip in front
        // of the first admin paint.
        void apiClient.get("/api/v1/csrf-token").catch((error: unknown) => {
          // Not critical for the initial load.
          console.warn("Failed to fetch CSRF token, continuing:", error);
        });

        // Check if there's a valid session by calling /api/v1/users/me
        try {
          const response = await authApi.me();
          if (cancelled) {
            return;
          }

          const user = response.user;
          if (user && isBackofficeRole(user.role)) {
            // Session is valid, restore auth state
            signIn({
              id: user.id,
              username: user.username,
              displayName: user.displayName,
              email: user.email,
              role: user.role,
            });
          }
        } catch {
          // Session is invalid or expired - user needs to log in
          // This is expected for users who haven't logged in yet
          if (!cancelled) {
            console.warn("No valid session found, user needs to log in");
          }
        }
      } catch (error) {
        if (!cancelled) {
          console.error("Error restoring session:", error);
        }
      } finally {
        if (!cancelled) {
          setIsInitializing(false);
        }
      }
    };

    void restoreSession();

    return () => {
      cancelled = true;
    };
  }, [signIn]);

  return (
    <div
      style={{
        minHeight: "100vh",
        background: "var(--color-bg)",
        color: "var(--color-text-primary)",
      }}
    >
      <QueryClientProvider client={queryClient}>
        <BrowserRouter>
          <Routes>
            <Route path="/login" element={<Login />} />
            <Route
              path="/"
              element={
                <ProtectedRoute isInitializing={isInitializing}>
                  <Layout />
                </ProtectedRoute>
              }
            >
              <Route index element={<StartPage />} />
              <Route element={<RoleRoute allows={mayManageLegal} />}>
                <Route path="legal" element={<LegalPage />} />
              </Route>
              <Route element={<RoleRoute allows={isAdministrator} />}>
                <Route path="translations" element={<TranslationsPage />} />
                <Route path="messages" element={<MessagesPage />} />
                <Route path="audit-logs" element={<AuditLogsPage />} />
                <Route path="settings" element={<SettingsPage />} />
                <Route path="measurements" element={<MeasurementsPage />} />
                <Route path="exercises" element={<ExercisesPage />} />
                <Route path="users" element={<UsersPage />} />
                <Route path="admin/reports" element={<ContentReportsV2 />} />
                <Route path="superadmin/privileges" element={<PrivilegeManagementPage />} />
              </Route>
            </Route>
          </Routes>
        </BrowserRouter>
      </QueryClientProvider>
    </div>
  );
};

export default App;
