import type React from "react";
import { useTranslation } from "react-i18next";
import { MetricCard } from "@fitvibe/ui";
import { VIBE_KEYS } from "../../constants/vibes";
import type { VibeBalanceEntry } from "../../services/progressApi";
import { VibeMetricLabel } from "./VibeMetricLabel";

/** Shares and form read as whole percentages; levels as whole numbers. */
const PERCENT_DECIMALS = 0;
const LEVEL_DECIMALS = 0;

/**
 * Vibe balance (FR-015): one card per Vibe with its share of the period's
 * training, then its level, the level's change and its form. Each value is
 * written out, so nothing depends on colour, and there is no overall score.
 */
export const VibeBalanceList: React.FC<{ vibes: VibeBalanceEntry[] }> = ({ vibes }) => {
  const { t, i18n } = useTranslation();
  const percent = new Intl.NumberFormat(i18n.language, {
    style: "percent",
    maximumFractionDigits: PERCENT_DECIMALS,
  });
  const level = new Intl.NumberFormat(i18n.language, { maximumFractionDigits: LEVEL_DECIMALS });
  const change = new Intl.NumberFormat(i18n.language, {
    maximumFractionDigits: LEVEL_DECIMALS,
    signDisplay: "exceptZero",
  });
  const ordered = [...vibes].sort((a, b) => VIBE_KEYS.indexOf(a.vibe) - VIBE_KEYS.indexOf(b.vibe));

  return (
    <ul className="metric-card-grid" data-component="vibe-balance-list">
      {ordered.map((item) => (
        <li key={item.vibe} data-vibe={item.vibe}>
          <MetricCard
            label={<VibeMetricLabel vibe={item.vibe} />}
            value={t("vibeBalance.share", { value: percent.format(item.share ?? 0) })}
            supportingText={[
              t("vibeBalance.sessions", { count: item.sessions }),
              t("vibeBalance.level", {
                value: level.format(item.level),
                change: change.format(item.level_change),
              }),
              item.form === null
                ? t("vibeBalance.formNone")
                : t("vibeBalance.form", { value: percent.format(item.form) }),
            ].join(" · ")}
          />
        </li>
      ))}
    </ul>
  );
};

VibeBalanceList.displayName = "VibeBalanceList";
