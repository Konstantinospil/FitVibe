import type { TFunction } from "i18next";
import type { SessionExerciseSet, SessionSetSource } from "../../services/sessionApi";
import { formatClock } from "../execution/liveWorkout";
import { fromStoredKg, type LoadUnit } from "../units/load";

/**
 * Text for a set's values, shared by the session page and the live workout so a
 * target reads the same everywhere (ADR-042).
 */
type Translate = TFunction;

const SUMMARY_SEPARATOR = " · ";

export function metric(t: Translate, key: string, value: string | number | null | undefined) {
  return value === null || value === undefined ? null : t(`sessionDetail.${key}`, { value });
}

/** Load stored in kilograms, shown in the athlete's unit (issue 89). */
export function loadMetric(t: Translate, kg: number | null | undefined, unit: LoadUnit) {
  return kg === null || kg === undefined
    ? null
    : metric(t, unit === "lb" ? "loadLb" : "load", fromStoredKg(kg, unit));
}

export const joinMetrics = (parts: Array<string | null>) =>
  parts.filter((part): part is string => Boolean(part)).join(SUMMARY_SEPARATOR);

type SetValues = Pick<
  SessionExerciseSet,
  "reps" | "weight_kg" | "duration_sec" | "distance_m" | "rpe" | "rest_sec" | "heart_rate_bpm"
>;

export function valuesSummary(
  t: Translate,
  values: Partial<SetValues> | null | undefined,
  unit: LoadUnit,
) {
  return joinMetrics([
    metric(t, "reps", values?.reps),
    loadMetric(t, values?.weight_kg, unit),
    metric(t, "duration", values?.duration_sec),
    metric(t, "distance", values?.distance_m),
    metric(t, "rpe", values?.rpe),
    metric(t, "heartRate", values?.heart_rate_bpm),
    metric(t, "rest", values?.rest_sec),
  ]);
}

/** What was done for completed sets, the target for the rest (ADR-042). */
export function setSummary(t: Translate, set: SessionExerciseSet, unit: LoadUnit) {
  const target = valuesSummary(t, set.planned, unit);
  if (set.status !== "completed") {
    return target || t("sessionDetail.unrecorded");
  }
  const performed =
    joinMetrics([
      valuesSummary(t, set, unit),
      metric(t, "workTime", typeof set.work_sec === "number" ? formatClock(set.work_sec) : null),
    ]) || t("sessionDetail.unrecorded");
  return target ? `${performed} (${t("sessionDetail.target", { value: target })})` : performed;
}

/** A status or heading, followed by a mark for work added while training (issue 365). */
export const withAddedMark = (t: Translate, text: string, source: SessionSetSource) =>
  joinMetrics([text, source === "added" ? t("sessionDetail.added") : null]);
