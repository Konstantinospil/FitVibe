import type { BodyPart, VibeCode } from "@fitvibe/contracts";

/**
 * Fixed values that describe an exercise (ADR-085), shared by the athlete app and the
 * Backoffice. The server refuses anything else. What only forms and filters need is in
 * `exerciseForm.ts`, because everything in this package's index loads with every page.
 */

/** The six Vibes in their canonical order. */
export const VIBE_CODES = [
  "strength",
  "agility",
  "endurance",
  "explosivity",
  "intelligence",
  "regeneration",
] as const satisfies readonly VibeCode[];

/** In the order that breaks ties on the calendar. */
export const BODY_PARTS = [
  "chest",
  "back",
  "shoulders",
  "arms",
  "core",
  "legs",
  "full_body",
] as const satisfies readonly BodyPart[];
