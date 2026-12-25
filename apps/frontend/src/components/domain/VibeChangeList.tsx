import type React from "react";
import { useTranslation } from "react-i18next";
import { MetricCard } from "@fitvibe/ui";
import { VIBE_KEYS, type VibeKey } from "../../constants/vibes";
import { vibeLevelFormat } from "../../lib/vibes/level";
import { VibeMetricLabel } from "./VibeMetricLabel";

export interface VibeChange {
  vibe: VibeKey;
  newLevel: number;
  change: number;
  points: number;
}

/**
 * The Vibe levels a workout moved (issue 289): one metric card per Vibe, with the
 * change as its value and the new level below. It shows what the server awarded;
 * how levels are calculated stays there.
 */
export const VibeChangeList: React.FC<{ changes: VibeChange[] }> = ({ changes }) => {
  const { t, i18n } = useTranslation();
  const format = vibeLevelFormat(i18n.language);
  // The Vibes in their usual order, not the server's.
  const ordered = [...changes].sort(
    (a, b) => VIBE_KEYS.indexOf(a.vibe) - VIBE_KEYS.indexOf(b.vibe),
  );

  return (
    <ul className="metric-card-grid">
      {ordered.map((item) => (
        <li key={item.vibe}>
          <MetricCard
            label={<VibeMetricLabel vibe={item.vibe} />}
            value={format.change(item.change)}
            supportingText={[
              t("vibeChanges.level", { value: format.level(item.newLevel) }),
              t("homeSurface.session.points", { count: item.points }),
            ].join(" · ")}
          />
        </li>
      ))}
    </ul>
  );
};

VibeChangeList.displayName = "VibeChangeList";
