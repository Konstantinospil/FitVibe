import type { TFunction } from "i18next";
import type { SessionExerciseSet, SessionSetSource } from "../../services/sessionApi";
import { formatClock } from "../execution/liveWorkout";
import { fromStoredMetres, type DistanceUnit } from "../units/distance";
import { fromStoredKg, type LoadUnit } from "../units/load";
import type { SetUnits } from "../units/useSetUnits";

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

const DISTANCE_KEYS: Record<DistanceUnit, string> = {
  m: "distance",
  km: "distanceKm",
  yd: "distanceYd",
  mi: "distanceMi",
};

/** Distance stored in metres, shown in the exercise's unit (ADR-081). */
export function distanceMetric(
  t: Translate,
  metres: number | null | undefined,
  unit: DistanceUnit,
) {
  return metres === null || metres === undefined
    ? null
    : metric(t, DISTANCE_KEYS[unit], fromStoredMetres(metres, unit));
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
  units: SetUnits,
) {
  return joinMetrics([
    metric(t, "reps", values?.reps),
    loadMetric(t, values?.weight_kg, units.load),
    metric(t, "duration", values?.duration_sec),
    distanceMetric(t, values?.distance_m, units.distance),
    metric(t, "rpe", values?.rpe),
    metric(t, "heartRate", values?.heart_rate_bpm),
    metric(t, "rest", values?.rest_sec),
  ]);
}

/** What was done for completed sets, the target for the rest (ADR-042). */
export function setSummary(t: Translate, set: SessionExerciseSet, units: SetUnits) {
  const target = valuesSummary(t, set.planned, units);
  if (set.status !== "completed") {
    return target || t("sessionDetail.unrecorded");
  }
  const performed =
    joinMetrics([
      valuesSummary(t, set, units),
      metric(t, "workTime", typeof set.work_sec === "number" ? formatClock(set.work_sec) : null),
    ]) || t("sessionDetail.unrecorded");
  return target ? `${performed} (${t("sessionDetail.target", { value: target })})` : performed;
}

/** A status or heading, followed by a mark for work added while training (issue 365). */
export const withAddedMark = (t: Translate, text: string, source: SessionSetSource) =>
  joinMetrics([text, source === "added" ? t("sessionDetail.added") : null]);
