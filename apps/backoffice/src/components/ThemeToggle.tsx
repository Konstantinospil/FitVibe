import type React from "react";
import { useUiText } from "../i18n/ui";
import { Sun, Moon } from "lucide-react";
import { useThemeStore } from "../store/theme.store";
import { useThemeColors } from "../hooks/useThemeColors";

const ThemeToggle: React.FC = () => {
  const { theme, toggleTheme } = useThemeStore();
  const colors = useThemeColors();
  const t = useUiText();

  return (
    <button
      type="button"
      onClick={toggleTheme}
      style={{
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        background: colors.surface,
        border: `var(--control-border-width) solid ${colors.border}`,
        borderRadius: "var(--radius-full)",
        color: colors.textSecondary,
        fontSize: "var(--type-supporting-size)",
        padding: "var(--space-xs) var(--space-sm)",
        cursor: "pointer",
        transition: "background 150ms ease, color 150ms ease",
        gap: "var(--space-xs)",
      }}
      aria-label={theme === "dark" ? t("theme.toLight") : t("theme.toDark")}
      title={theme === "dark" ? t("theme.toLight") : t("theme.toDark")}
    >
      {theme === "dark" ? <Sun size={18} /> : <Moon size={18} />}
    </button>
  );
};

export default ThemeToggle;
