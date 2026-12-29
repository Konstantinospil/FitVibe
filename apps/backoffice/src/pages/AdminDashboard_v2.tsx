import type React from "react";
import { useUiText } from "../i18n/ui";
import { NavLink, useLocation } from "react-router-dom";
import { isAdministrator, mayManageLegal, useAuthStore } from "../store/auth.store";
import {
  Users,
  Settings as SettingsIcon,
  AlertTriangle,
  Dumbbell,
  Languages,
  Mail,
  Ruler,
  ListChecks,
  FileCheck2,
  ShieldCheck,
} from "lucide-react";

const NAV_ICON_SIZE = 20;

const AdminDashboardV2: React.FC = () => {
  const t = useUiText();
  const location = useLocation();
  const role = useAuthStore((state) => state.user?.role);

  const items = [
    {
      path: "/admin/reports",
      label: t("nav.reports"),
      icon: <AlertTriangle size={NAV_ICON_SIZE} />,
      description: t("nav.reportsDesc"),
    },
    {
      path: "/audit-logs",
      label: t("nav.audit"),
      icon: <ListChecks size={NAV_ICON_SIZE} />,
      description: t("nav.auditDesc"),
    },
    {
      path: "/messages",
      label: t("nav.messages"),
      icon: <Mail size={NAV_ICON_SIZE} />,
      description: t("nav.messagesDesc"),
    },
    {
      path: "/users",
      label: t("nav.users"),
      icon: <Users size={NAV_ICON_SIZE} />,
      description: t("nav.usersDesc"),
    },
    {
      path: "/settings",
      label: t("nav.settings"),
      icon: <SettingsIcon size={NAV_ICON_SIZE} />,
      description: t("nav.settingsDesc"),
    },
    {
      path: "/translations",
      label: t("nav.translations"),
      icon: <Languages size={NAV_ICON_SIZE} />,
      description: t("nav.translationsDesc"),
    },
    {
      path: "/measurements",
      label: t("nav.measurements"),
      icon: <Ruler size={NAV_ICON_SIZE} />,
      description: t("nav.measurementsDesc"),
    },
    {
      path: "/exercises",
      label: t("nav.exercises"),
      icon: <Dumbbell size={NAV_ICON_SIZE} />,
      description: t("nav.exercisesDesc"),
    },
  ];

  const legalItem = {
    path: "/legal",
    label: t("nav.legal"),
    icon: <FileCheck2 size={NAV_ICON_SIZE} />,
    description: t("nav.legalDesc"),
  };
  if (!isAdministrator(role)) {
    items.length = 0;
  }
  if (mayManageLegal(role)) {
    items.push(legalItem);
  }
  if (role === "superadmin") {
    items.splice(5, 0, {
      path: "/superadmin/privileges",
      label: t("nav.privileges"),
      icon: <ShieldCheck size={NAV_ICON_SIZE} />,
      description: t("nav.privilegesDesc"),
    });
  }

  return (
    <div className="grid grid--gap-md">
      <div>
        <h2 style={{ marginBottom: "calc(var(--space-xs) / 2)" }}>{t("nav.dashboard")}</h2>
      </div>

      <div
        className="grid grid--gap-sm"
        style={{
          maxHeight: "calc(100vh - var(--admin-nav-offset))",
          overflowY: "auto",
          paddingRight: "calc(var(--space-xs) / 2)",
        }}
      >
        {items.map((item) => {
          const isActive = location.pathname === item.path;
          return (
            <NavLink key={item.path} to={item.path} className="admin-nav-link">
              <div className="flex flex--align-center flex--gap-xs">
                <span
                  style={{
                    color: isActive ? "var(--color-accent)" : "var(--color-text-secondary)",
                  }}
                >
                  {item.icon}
                </span>
                <span className="text-09 font-weight-600">{item.label}</span>
              </div>
              <span className="admin-nav-link__description text-08 text-secondary">
                {item.description}
              </span>
            </NavLink>
          );
        })}
      </div>
    </div>
  );
};

export default AdminDashboardV2;
