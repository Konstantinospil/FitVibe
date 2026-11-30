import type { DomainCode } from "./points.types.js";

/** The six Vibes (domains) in their canonical order. */
export const VIBE_DOMAIN_CODES = [
  "strength",
  "agility",
  "endurance",
  "explosivity",
  "intelligence",
  "regeneration",
] as const satisfies readonly DomainCode[];

/** ADR-034 Vibe level bounds: every athlete starts at `initial`, and levels stay within min–max. */
export const VIBE_LEVEL_LIMITS = { min: 100, initial: 1000, max: 3000 } as const;

/** Starting rating deviation and volatility of a new athlete's Vibe levels (ADR-034). */
export const VIBE_LEVEL_INITIAL_RD = 350;
export const VIBE_LEVEL_INITIAL_VOLATILITY = 0.06;

/** A Vibe level as a share of its range, clamped to [0, 1]: (L − min) / (max − min). */
export function normalizeVibeLevel(level: number): number {
  const share = (level - VIBE_LEVEL_LIMITS.min) / (VIBE_LEVEL_LIMITS.max - VIBE_LEVEL_LIMITS.min);
  return Math.min(1, Math.max(0, share));
}
