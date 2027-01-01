import { VIBE_KEYS, type VibeKey } from "../../constants/vibes";

/**
 * Every cached piece of the Library's Workouts tab (both lists and each
 * workout's details) starts with this key, so saving, sharing or removing a
 * workout can refresh all of it at once (ADR-052).
 *
 * Kept outside `hooks/` for the same reason as CALENDAR_QUERY_KEY.
 */
export const LIBRARY_WORKOUTS_QUERY_KEY = ["library", "workouts"] as const;

/** The Library opened on its Workouts tab. */
export const LIBRARY_WORKOUTS_PATH = "/library?tab=workouts";

/** The Vibes a workout trains, from its exercises' main Vibes, in canonical Vibe order. */
export function workoutVibes(typeCodes: readonly string[]): VibeKey[] {
  return VIBE_KEYS.filter((vibe) => typeCodes.includes(vibe));
}
