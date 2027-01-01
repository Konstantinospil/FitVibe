/**
 * Load is stored in kilograms (two decimals, `weight_kg`) and entered and shown in
 * the unit the athlete chose for it (issue 89, ADR-087).
 */
import type { LoadUnit, MeasurementSystem } from "@fitvibe/contracts";
import { TRAINING_DATA_CONFIG } from "../../config/trainingSurfaces";
import { roundTo, type RoundingMode } from "../math/round";

export type { LoadUnit, MeasurementSystem };

export const LOAD_UNITS = ["kg", "lb"] as const satisfies readonly LoadUnit[];

/** Exact by definition (international avoirdupois pound). */
export const KG_PER_LB = 0.45359237;

/** Kilograms are stored with two decimals (`weight_kg`, numeric(8,2)). */
const STORED_DECIMALS = 2;
/** Weights shown in pounds, to one decimal. */
export const SHOWN_LB_DECIMALS = 1;
/** Body weight is typed with up to two decimals (Settings). */
export const BODY_WEIGHT_INPUT_DECIMALS = 2;

/** The weight unit a measurement system starts with, until the athlete chooses one. */
export const loadUnitFor = (system: MeasurementSystem | null | undefined): LoadUnit =>
  system === "imperial" ? "lb" : "kg";

/** Kilograms as stored → the number to show or prefill in `unit`. */
export function fromStoredKg(kg: number, unit: LoadUnit, mode?: RoundingMode): number {
  return unit === "lb" ? roundTo(kg / KG_PER_LB, SHOWN_LB_DECIMALS, mode) : kg;
}

/** A value entered in `unit` → kilograms to store. */
export function toStoredKg(value: number, unit: LoadUnit): number {
  return unit === "lb" ? roundTo(value * KG_PER_LB, STORED_DECIMALS) : value;
}

/** Body weight accepted by the profile, in kilograms (the backend checks the same range). */
export const BODY_WEIGHT_KG_LIMITS = {
  min: TRAINING_DATA_CONFIG.bodyWeightMinKg,
  max: TRAINING_DATA_CONFIG.bodyWeightMaxKg,
} as const;
