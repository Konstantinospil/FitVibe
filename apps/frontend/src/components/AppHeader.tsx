import type React from "react";
import { useMemo, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import {
  CalendarDays,
  ChartColumn,
  Home,
  LayoutDashboard,
  Library,
  LogOut,
  Settings,
  type LucideIcon,
} from "lucide-react";
import { Button, IconButton } from "@fitvibe/ui";
import { useTranslation } from "react-i18next";
import BrandLogo from "./BrandLogo";
import LanguageSwitcher from "./LanguageSwitcher";
import ThemeToggle from "./ThemeToggle";
import { useThemeStore } from "../store/theme.store";
import { AppNavigationItem } from "./composites/AppNavigationItem";
import { useCompactOnOverflow } from "../hooks/useCompactOnOverflow";
import "./AppHeader.css";

export type AppHeaderVariant = "standard" | "writing";

type HeaderNavItem = {
  to: string;
  labelKey: string;
  icon: LucideIcon;
};

export type AppHeaderProps = {
  variant?: AppHeaderVariant;
  slogan?: string;
  availablePaths?: readonly string[];
  onSignOut: () => void | Promise<void>;
};

const DEFAULT_AVAILABLE_PATHS = ["/"] as const;

const NAV_ITEMS: readonly HeaderNavItem[] = [
  { to: "/", labelKey: "navigation.home", icon: Home },
  {
    to: "/calendar",
    labelKey: "navigation.calendar",
    icon: CalendarDays,
  },
  {
    to: "/insights",
    labelKey: "navigation.insights",
    icon: ChartColumn,
  },
  {
    to: "/library",
    labelKey: "navigation.library",
    icon: Library,
  },
  {
    to: "/dashboard",
    labelKey: "navigation.dashboard",
    icon: LayoutDashboard,
  },
  {
    to: "/settings",
    labelKey: "navigation.settings",
    icon: Settings,
  },
];

const isActivePath = (pathname: string, target: string) =>
  target === "/" ? pathname === "/" : pathname === target || pathname.startsWith(`${target}/`);

const AppHeader: React.FC<AppHeaderProps> = ({
  variant = "writing",
  slogan,
  availablePaths = DEFAULT_AVAILABLE_PATHS,
  onSignOut,
}) => {
  const { t } = useTranslation();
  const location = useLocation();
  const theme = useThemeStore((state) => state.theme);
  const [isSigningOut, setIsSigningOut] = useState(false);

  const enabledPaths = useMemo(() => new Set(availablePaths), [availablePaths]);

  const brandSlogan = slogan ?? t("brand.slogan");
  const signOutLabel = t("navigation.signOut");
  const navLabels = NAV_ITEMS.map((item) => t(item.labelKey));

  // Labels collapse to icons below 1280px by CSS alone (the server-rendered
  // default). Above that, long locales (fr, el) can still overflow, so the
  // header also collapses whenever its labelled layout is measured too wide.
  const innerRef = useRef<HTMLDivElement>(null);
  const compact = useCompactOnOverflow(
    innerRef,
    JSON.stringify([variant, brandSlogan, signOutLabel, navLabels]),
  );

  const handleSignOut = async () => {
    if (isSigningOut) {
      return;
    }

    setIsSigningOut(true);
    try {
      await onSignOut();
    } finally {
      setIsSigningOut(false);
    }
  };

  return (
    <header
      className={`app-header app-header--${variant}`}
      data-component="app-header"
      data-variant={variant}
      data-theme={theme}
    >
      <div ref={innerRef} className="app-header__inner" data-compact={compact ? "true" : undefined}>
        <div className="app-header__brand">
          <BrandLogo size="sm" priority />
          {variant === "writing" ? <span className="app-header__slogan">{brandSlogan}</span> : null}
        </div>

        <nav className="app-header__navigation" aria-label={t("navigation.main")}>
          {NAV_ITEMS.map((item, index) => {
            const label = navLabels[index];
            const Icon = item.icon;
            const enabled = enabledPaths.has(item.to);
            const active = enabled && isActivePath(location.pathname, item.to);

            return (
              <AppNavigationItem
                key={item.to}
                to={item.to}
                label={label}
                icon={<Icon />}
                active={active}
                disabled={!enabled}
                showLabel={variant === "writing"}
              />
            );
          })}
        </nav>

        <div className="app-header__utilities">
          <ThemeToggle variant="header" />
          <LanguageSwitcher variant="header" persistPreference />
          {variant === "standard" ? (
            <IconButton
              icon={<LogOut aria-hidden="true" />}
              label={signOutLabel}
              variant="ghost"
              size="lg"
              disabled={isSigningOut}
              onClick={() => {
                void handleSignOut();
              }}
              className="app-header__logout"
            />
          ) : (
            <Button
              variant="ghost"
              size="lg"
              isLoading={isSigningOut}
              onClick={() => {
                void handleSignOut();
              }}
              className="app-header__logout"
              aria-label={signOutLabel}
              title={signOutLabel}
              leadingIcon={<LogOut aria-hidden="true" />}
            >
              <span className="app-header__logout-label">{signOutLabel}</span>
            </Button>
          )}
        </div>
      </div>
    </header>
  );
};

export default AppHeader;
