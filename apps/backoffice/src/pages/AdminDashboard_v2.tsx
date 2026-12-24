import type React from "react";
import { useState } from "react";
import { useUiText } from "../i18n/ui";
import { NavLink, useLocation } from "react-router-dom";
import { useAuthStore } from "../store/auth.store";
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
  const [hoveredPath, setHoveredPath] = useState<string | null>(null);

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
    {
      path: "/legal-publications",
      label: t("nav.legal"),
      icon: <FileCheck2 size={NAV_ICON_SIZE} />,
      description: t("nav.legalDesc"),
    },
  ];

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
        <h2 style={{ marginBottom: "0.35rem" }}>{t("nav.dashboard")}</h2>
      </div>

      <div
        className="grid grid--gap-sm"
        style={{
          maxHeight: "calc(100vh - 260px)",
          overflowY: "auto",
          paddingRight: "0.25rem",
        }}
      >
        {items.map((item) => {
          const isActive = location.pathname === item.path;
          const isExpanded = hoveredPath === item.path;
          return (
            <NavLink
              key={item.path}
              to={item.path}
              onMouseEnter={() => setHoveredPath(item.path)}
              onMouseLeave={() => setHoveredPath(null)}
              style={{
                padding: isExpanded ? "1rem" : "0.8rem",
                borderRadius: "var(--radius-md)",
                border: `1px solid ${isActive ? "var(--color-accent)" : "var(--color-border)"}`,
                background: isActive
                  ? "var(--surface-success-subtle)"
                  : "var(--color-surface-glass)",
                color: "inherit",
                display: "grid",
                gap: "0.5rem",
                transition: "all 160ms ease",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: "0.6rem" }}>
                <span
                  style={{
                    color: isActive ? "var(--color-accent)" : "var(--color-text-secondary)",
                  }}
                >
                  {item.icon}
                </span>
                <span className="text-09 font-weight-600">{item.label}</span>
              </div>
              <span
                className="text-08 text-secondary"
                style={{
                  maxHeight: isExpanded ? "120px" : "0",
                  opacity: isExpanded ? "var(--opacity-full)" : "var(--opacity-disabled)",
                  overflow: "hidden",
                  transition: "max-height 160ms ease, opacity 160ms ease",
                }}
              >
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
