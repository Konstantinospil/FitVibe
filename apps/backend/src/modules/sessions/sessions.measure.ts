import type { Knex } from "knex";
import type { ExerciseMeasure } from "@fitvibe/contracts";
import { HttpError } from "../../utils/http.js";
import { EXERCISE_MEASURES, MEASURE_METRICS } from "../exercises/exercise.types.js";

type MeasuredMetric = (typeof MEASURE_METRICS)[ExerciseMeasure][number];

/** Where each metric is stored: performed, a set's target and the exercise's target. */
const METRIC_COLUMNS: Record<MeasuredMetric, readonly string[]> = {
  reps: ["s.reps", "s.planned_reps", "p.reps"],
  weight_kg: ["s.weight_kg", "s.planned_weight_kg", "p.load"],
  duration_sec: ["s.duration_sec", "s.planned_duration_sec", "p.duration"],
  distance_m: ["s.distance_m", "s.planned_distance_m", "p.distance_m"],
};
const METRICS = Object.keys(METRIC_COLUMNS) as MeasuredMetric[];

const measuresWithout = (metric: MeasuredMetric): ExerciseMeasure[] =>
  EXERCISE_MEASURES.filter(
    (measure) => !(MEASURE_METRICS[measure] as readonly MeasuredMetric[]).includes(metric),
  );

/** One interval round lasts its work time, whatever the exercise measures (ADR-046). */
const exceptIn = (metric: MeasuredMetric) =>
  metric === "duration_sec" ? "AND b.kind IS DISTINCT FROM 'interval'" : "";

const MISFITS = METRICS.map(
  (metric) => `
    WHEN ex.measure = ANY(?) ${exceptIn(metric)}
      AND num_nonnulls(${METRIC_COLUMNS[metric].join(", ")}) > 0 THEN '${metric}'`,
).join("");

/**
 * Refuses a workout whose sets hold a value the exercise doesn't measure, such as
 * repetitions for a stretch (US-2.11-AC01). Call it in the transaction that wrote them.
 */
export async function assertSetsFitMeasure(trx: Knex.Transaction, sessionId: string) {
  const { rows } = await trx.raw<{
    rows: Array<{ order_index: number; measure: ExerciseMeasure; metric: MeasuredMetric }>;
  }>(
    `SELECT * FROM (
       SELECT se.order_index, ex.measure, CASE ${MISFITS} END AS metric
         FROM session_exercises se
         JOIN exercises ex ON ex.id = se.exercise_id
         LEFT JOIN session_blocks b ON b.id = se.block_id
         LEFT JOIN planned_exercise_attributes p ON p.session_exercise_id = se.id
         LEFT JOIN exercise_sets s ON s.session_exercise_id = se.id
        WHERE se.session_id = ?
     ) AS checked
      WHERE metric IS NOT NULL
      LIMIT 1`,
    [...METRICS.map(measuresWithout), sessionId],
  );
  const misfit = rows[0];
  if (misfit) {
    throw new HttpError(
      422,
      "E.SESSION.METRIC_NOT_ALLOWED",
      `exercise ${misfit.order_index}: ${misfit.metric} doesn't suit an exercise measured by ${misfit.measure}`,
      misfit,
    );
  }
}
