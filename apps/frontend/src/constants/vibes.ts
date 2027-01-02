import type { VibeCode } from "@fitvibe/contracts";
import { VIBE_CODES } from "@fitvibe/ui";

export type VibeKey = VibeCode;

/** The six Vibes in their canonical order. */
export const VIBE_KEYS: readonly VibeKey[] = VIBE_CODES;

export const isVibeKey = (value: string): value is VibeKey =>
  (VIBE_KEYS as readonly string[]).includes(value);

/** Text key of a Vibe's name. */
export const vibeNameKey = (vibe: VibeKey) => `vibes.${vibe}.name`;
