/**
 * Distance is stored in metres (two decimals, `distance_m`) and entered and shown in a
 * unit that suits the exercise and the athlete's metric/imperial preference (ADR-081).
 */
import type { DistanceProfile } from "@fitvibe/contracts";
import { roundTo } from "../math/round";
import type { MeasurementSystem } from "./load";

export type { DistanceProfile };

export const DISTANCE_UNITS = ["m", "km", "yd", "mi"] as const;
export type DistanceUnit = (typeof DISTANCE_UNITS)[number];

/** Yard and mile are exact by definition (international yard). */
export const METRES_PER_UNIT: Record<DistanceUnit, number> = {
  m: 1,
  km: 1000,
  yd: 0.9144,
  mi: 1609.344,
};

/** Metres are stored with two decimals (`distance_m`, numeric(12,2)). */
const STORED_DECIMALS = 2;
const SHOWN_DECIMALS: Record<DistanceUnit, number> = { m: 2, km: 3, yd: 1, mi: 2 };

const UNIT_BY_PROFILE: Record<DistanceProfile, Record<MeasurementSystem, DistanceUnit>> = {
  route: { metric: "km", imperial: "mi" },
  pool: { metric: "m", imperial: "yd" },
  short: { metric: "m", imperial: "yd" },
  // Rowing machines count metres everywhere.
  erg: { metric: "m", imperial: "m" },
};

/** An exercise without a profile, such as a lunge, covers a short stretch if any. */
export const defaultDistanceUnit = (
  profile: DistanceProfile | null | undefined,
  system: MeasurementSystem,
): DistanceUnit => UNIT_BY_PROFILE[profile ?? "short"][system];

/** The units of a profile as a form names them, such as "km / mi". */
export const profileUnits = (profile: DistanceProfile | null): string =>
  [
    ...new Set([defaultDistanceUnit(profile, "metric"), defaultDistanceUnit(profile, "imperial")]),
  ].join(" / ");

/** The profiles with units of their own; the others match an exercise without one. */
export const PROFILES_WITH_OWN_UNITS: readonly DistanceProfile[] = ["route", "erg"];

/** Metres as stored → the number to show or prefill in `unit`. */
export const fromStoredMetres = (metres: number, unit: DistanceUnit): number =>
  roundTo(metres / METRES_PER_UNIT[unit], SHOWN_DECIMALS[unit]);

/** A value entered in `unit` → metres to store. */
export const toStoredMetres = (value: number, unit: DistanceUnit): number =>
  roundTo(value * METRES_PER_UNIT[unit], STORED_DECIMALS);
