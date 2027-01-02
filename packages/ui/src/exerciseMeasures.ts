import type { ExerciseMeasure } from "@fitvibe/contracts";

/** What a set of each measure can hold. Sets, rest and effort suit all of them. */
export const MEASURE_METRICS = {
  distance_duration: ["distance_m", "duration_sec", "weight_kg"],
  duration: ["duration_sec", "weight_kg"],
  repetition: ["reps", "weight_kg"],
  result: [],
} as const satisfies Record<ExerciseMeasure, readonly string[]>;

export type MeasuredMetric = (typeof MEASURE_METRICS)[ExerciseMeasure][number];

export const EXERCISE_MEASURES = Object.keys(MEASURE_METRICS) as ExerciseMeasure[];
