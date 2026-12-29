import type React from "react";
import { useMemo } from "react";
import { useUiText } from "../i18n/ui";
import { Outlet, useNavigate } from "react-router-dom";
import { isAdministrator, useAuthStore } from "../store/auth.store";
import { useThemeStore } from "../store/theme.store";
import ThemeToggle from "./ThemeToggle";
import { authApi } from "../services/api";
// The FitVibe mark, the same files the athlete app serves (apps/frontend/public).
import brandMarkLight from "../assets/fitvibe-mark-light.svg";
import brandMarkDark from "../assets/fitvibe-mark-dark.svg";
import AdminDashboardV2 from "../pages/AdminDashboard_v2";
import AdminStatusHeader from "./AdminStatusHeader";

const Layout: React.FC = () => {
  const t = useUiText();
  const navigate = useNavigate();
  const user = useAuthStore((state) => state.user);
  const signOut = useAuthStore((state) => state.signOut);
  const theme = useThemeStore((state) => state.theme);

  const logo = useMemo(() => {
    return theme === "dark" ? brandMarkDark : brandMarkLight;
  }, [theme]);

  const handleLogout = async () => {
    try {
      await authApi.logout();
    } catch (err) {
      console.error("Logout error:", err);
    }
    signOut();
    void navigate("/login");
  };

  return (
    <div className="backoffice-shell">
      <aside className="backoffice-sidebar">
        <div className="backoffice-brand">
          <img
            src={logo}
            alt={t("common.logoAlt")}
            className="backoffice-brand__logo"
            width={32}
            height={32}
          />
        </div>

        <div className="backoffice-navigation">
          <AdminDashboardV2 />
        </div>

        <div className="backoffice-account">
          <div className="backoffice-account__identity">
            {t("common.loggedInAs")} {user?.displayName || user?.username}
          </div>
          <ThemeToggle />
          <button
            onClick={() => void handleLogout()}
            className="backoffice-account__logout"
            type="button"
          >
            {t("common.logout")}
          </button>
        </div>
      </aside>

      <main className="backoffice-main">
        {isAdministrator(user?.role) ? <AdminStatusHeader /> : null}
        <Outlet />
      </main>
    </div>
  );
};

export default Layout;
