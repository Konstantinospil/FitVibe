import type React from "react";
import { useTranslation } from "react-i18next";
import type { VibeKey } from "../../constants/vibes";
import { VibeIcon } from "./VibeIcon";

/** A metric card label for one Vibe: its element icon and its name. */
export const VibeMetricLabel: React.FC<{ vibe: VibeKey }> = ({ vibe }) => {
  const { t } = useTranslation();
  return (
    <span className="vibe-metric-label">
      <VibeIcon vibe={vibe} />
      {t(`vibes.${vibe}.name`)}
    </span>
  );
};

VibeMetricLabel.displayName = "VibeMetricLabel";
