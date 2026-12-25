import type React from "react";
import type { VibeKey } from "../../constants/vibes";
import { VibeIcon } from "./VibeIcon";

export interface VibeBadgeProps {
  vibe: VibeKey;
  label: string;
  /** Written out below the name, e.g. "Level 12.4". */
  level?: string;
  /** Written out below the level, e.g. "340 points". */
  points?: string;
  selected?: boolean;
  onSelect?: (vibe: VibeKey) => void;
}

/**
 * One Vibe as a selectable hexagon with its name, level and points as text, so
 * nothing needs a click or relies on colour (issue 348). That text is also the
 * accessible name; the spaces keep its parts apart when read out.
 */
export const VibeBadge: React.FC<VibeBadgeProps> = ({
  vibe,
  label,
  level,
  points,
  selected = false,
  onSelect,
}) => (
  <button
    type="button"
    className="vibe-badge-button"
    data-vibe={vibe}
    aria-pressed={selected}
    onClick={() => onSelect?.(vibe)}
  >
    <span data-component="vibe-badge" data-vibe={vibe} data-size="lg">
      <svg
        aria-hidden="true"
        viewBox="0 0 100 100"
        preserveAspectRatio="none"
        data-slot="vibe-frame"
      >
        <polygon data-slot="vibe-frame-shape" points="50,3 93,25 93,75 50,97 7,75 7,25" />
      </svg>
      <VibeIcon vibe={vibe} />
    </span>
    <span className="vibe-badge-button__name">{label}</span>{" "}
    {level ? <span className="typography-supporting">{level}</span> : null}{" "}
    {points ? <span className="typography-supporting text-secondary">{points}</span> : null}
  </button>
);

VibeBadge.displayName = "VibeBadge";
