import type { BodyPart, Equipment, ExerciseMeasure, VibeCode } from "@fitvibe/contracts";

/**
 * The fixed values that describe an exercise (ADR-085), shared by the athlete app and
 * the Backoffice. The server refuses anything else.
 */

/** What a set of each measure can hold. Sets, rest and effort suit all of them. */
export const MEASURE_METRICS = {
  distance_duration: ["distance_m", "duration_sec", "weight_kg"],
  duration: ["duration_sec", "weight_kg"],
  repetition: ["reps", "weight_kg"],
  result: [],
} as const satisfies Record<ExerciseMeasure, readonly string[]>;

export type MeasuredMetric = (typeof MEASURE_METRICS)[ExerciseMeasure][number];

export const EXERCISE_MEASURES = Object.keys(MEASURE_METRICS) as ExerciseMeasure[];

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

export const EQUIPMENT = [
  "backpack",
  "balance_gear",
  "band",
  "barbell",
  "bench",
  "bike",
  "boat_or_board",
  "box",
  "cable",
  "cardio_machine",
  "climbing_gear",
  "climbing_wall",
  "dumbbell",
  "foam_roller_or_ball",
  "game_or_puzzle",
  "horse",
  "kettlebell",
  "ladder_or_cones",
  "machine",
  "medicine_ball",
  "parallel_bars",
  "poles",
  "pull_up_bar",
  "rings",
  "skipping_rope",
  "skis_or_skates",
  "sled",
  "sports_gear",
  "strongman_gear",
  "trap_bar",
  "wall_or_obstacle",
  "water_gear",
  "wheelchair",
] as const satisfies readonly Equipment[];
