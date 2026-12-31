import type { ExerciseMeasure } from "@fitvibe/contracts";
import { MEASURE_METRICS, type MeasuredMetric } from "@fitvibe/ui/exercise-form";
import { optionalNonNegativeNumber } from "./numberInput";
import { TRAINING_DATA_CONFIG } from "../../config/trainingSurfaces";
import { fromStoredMetres, toStoredMetres, type DistanceUnit } from "../units/distance";
import { fromStoredKg, toStoredKg } from "../units/load";
import type { SetUnits } from "../units/useSetUnits";

/**
 * The values an athlete records for one set, shared by the manual Log and the live
 * workout so both validate and send sets the same way (ADR-042).
 */
export type SetMetric =
  "reps" | "weight_kg" | "duration_sec" | "distance_m" | "rpe" | "heart_rate_bpm";

/** Metrics a target can hold. Heart rate is a result only (issue 89). */
export type TargetMetric = Exclude<SetMetric, "heart_rate_bpm">;

/** The fields as typed. Load and distance are in the athlete's units until sent. */
export type SetMetricInputs = Record<SetMetric, string>;

export type SetMetricValues = { [K in SetMetric]?: number | null };

export type TargetMetricValues = { [K in TargetMetric]?: number | null };

export interface SetMetricField {
  metric: SetMetric;
  /** i18n key of the field label. */
  labelKey: string;
  integer: boolean;
  min: number;
  max?: number;
  /** A result with no target (heart rate): offered on every set, never prefilled. */
  resultOnly?: boolean;
}

/** Display order of the set fields. */
export const SET_METRIC_FIELDS: readonly SetMetricField[] = [
  { metric: "reps", labelKey: "workoutEditor.fields.repetitions", integer: true, min: 0 },
  { metric: "weight_kg", labelKey: "logSurface.fields.weight", integer: false, min: 0 },
  { metric: "duration_sec", labelKey: "workoutEditor.fields.duration", integer: true, min: 0 },
  { metric: "distance_m", labelKey: "logSurface.fields.distanceAmount", integer: false, min: 0 },
  {
    metric: "rpe",
    labelKey: "logSurface.fields.rpe",
    integer: true,
    min: TRAINING_DATA_CONFIG.setRpeMin,
    max: TRAINING_DATA_CONFIG.setRpeMax,
  },
  {
    metric: "heart_rate_bpm",
    labelKey: "logSurface.fields.heartRate",
    integer: true,
    min: TRAINING_DATA_CONFIG.setHeartRateMinBpm,
    max: TRAINING_DATA_CONFIG.setHeartRateMaxBpm,
    resultOnly: true,
  },
];

const MEASURED_METRICS = new Set<SetMetric>(Object.values(MEASURE_METRICS).flat());

/**
 * The fields that suit an exercise: what its measure can hold, and effort and heart rate
 * for every one (ADR-085). `timed` sets belong to an interval, whose rounds have a time
 * whatever the exercise measures. All fields for an exercise that no longer exists.
 */
export function setFieldsFor(
  measure: ExerciseMeasure | null | undefined,
  timed = false,
): readonly SetMetricField[] {
  if (!measure) {
    return SET_METRIC_FIELDS;
  }
  const own: readonly MeasuredMetric[] = MEASURE_METRICS[measure];
  return SET_METRIC_FIELDS.filter(
    ({ metric }) =>
      !MEASURED_METRICS.has(metric) ||
      own.some((item) => item === metric) ||
      (timed && metric === "duration_sec"),
  );
}

export const EMPTY_SET_INPUTS: SetMetricInputs = {
  reps: "",
  weight_kg: "",
  duration_sec: "",
  distance_m: "",
  rpe: "",
  heart_rate_bpm: "",
};

export const fieldFor = (metric: SetMetric): SetMetricField =>
  SET_METRIC_FIELDS.find((field) => field.metric === metric)!;

/** The field's label; load names the athlete's unit (issue 89). A distance shows its own. */
export const labelKeyFor = (field: SetMetricField, units: Pick<SetUnits, "load">): string =>
  field.metric === "weight_kg" && units.load === "lb"
    ? "logSurface.fields.weightLb"
    : field.labelKey;

export const isBlankSet = (inputs: SetMetricInputs, metrics = SET_METRIC_FIELDS) =>
  metrics.every(({ metric }) => !inputs[metric].trim());

/** The first filled field that is not a valid value, or null. Blank fields are allowed. */
export function invalidMetric(
  inputs: SetMetricInputs,
  metrics = SET_METRIC_FIELDS,
): SetMetric | null {
  for (const { metric, integer, min, max } of metrics) {
    if (!inputs[metric].trim()) {
      continue;
    }
    const value = optionalNonNegativeNumber(inputs[metric]);
    if (
      value === null ||
      (integer && !Number.isInteger(value)) ||
      value < min ||
      (max !== undefined && value > max)
    ) {
      return metric;
    }
  }
  return null;
}

/** Numbers to send, load in kilograms and distance in metres; blank fields become null. */
export function toMetricValues(inputs: SetMetricInputs, units: SetUnits): SetMetricValues {
  const load = optionalNonNegativeNumber(inputs.weight_kg);
  const distance = optionalNonNegativeNumber(inputs.distance_m);
  return {
    reps: optionalNonNegativeNumber(inputs.reps),
    weight_kg: load === null ? null : toStoredKg(load, units.load),
    duration_sec: optionalNonNegativeNumber(inputs.duration_sec),
    distance_m: distance === null ? null : toStoredMetres(distance, units.distance),
    rpe: optionalNonNegativeNumber(inputs.rpe),
    heart_rate_bpm: optionalNonNegativeNumber(inputs.heart_rate_bpm),
  };
}

/**
 * A set's stored values as a target, without converting units. Heart rate is left
 * out: a target never holds one.
 */
export function pickTargetValues(values: TargetMetricValues): Required<TargetMetricValues> {
  return {
    reps: values.reps ?? null,
    weight_kg: values.weight_kg ?? null,
    duration_sec: values.duration_sec ?? null,
    distance_m: values.distance_m ?? null,
    rpe: values.rpe ?? null,
  };
}

/** A stored distance as the field shows it in `unit`; blank without one. */
export const distanceText = (metres: number | null | undefined, unit: DistanceUnit): string =>
  metres === null || metres === undefined ? "" : String(fromStoredMetres(metres, unit));

/** Inputs prefilled from values as stored, such as a set's target. */
export function toMetricInputs(
  values: SetMetricValues | null | undefined,
  units: SetUnits,
): SetMetricInputs {
  const text = (value: number | null | undefined) =>
    value === null || value === undefined ? "" : String(value);
  const load = values?.weight_kg;
  return {
    reps: text(values?.reps),
    weight_kg: text(load === null || load === undefined ? load : fromStoredKg(load, units.load)),
    duration_sec: text(values?.duration_sec),
    distance_m: distanceText(values?.distance_m, units.distance),
    rpe: text(values?.rpe),
    heart_rate_bpm: text(values?.heart_rate_bpm),
  };
}

/**
 * Values to send for a set that started from `stored`: a load or distance the athlete
 * didn't touch stays exact, because showing it in another unit rounds it.
 */
export function toEditedValues(
  inputs: SetMetricInputs,
  stored: SetMetricValues | null | undefined,
  units: SetUnits,
): SetMetricValues {
  const values = toMetricValues(inputs, units);
  const shown = toMetricInputs(stored, units);
  for (const metric of ["weight_kg", "distance_m"] as const) {
    if (inputs[metric] === shown[metric]) {
      values[metric] = stored?.[metric] ?? null;
    }
  }
  return values;
}

/**
 * The distance field after its unit changed. A stored distance the athlete didn't touch
 * is converted; a typed number stays, because the unit is chosen to match it.
 */
export const distanceInUnit = (
  typed: string,
  stored: number | null | undefined,
  from: DistanceUnit,
  to: DistanceUnit,
): string => (typed === distanceText(stored, from) ? distanceText(stored, to) : typed);
