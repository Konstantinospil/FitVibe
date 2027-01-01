/**
 * Body weight is stored in kilograms (two decimals) and entered and shown in the
 * athlete's unit: kilograms, pounds, or stones and pounds (ADR-087).
 */
import type { BodyWeightUnit } from "@fitvibe/contracts";
import type { RoundingMode } from "../math/round";
import {
  BODY_WEIGHT_INPUT_DECIMALS,
  fromStoredKg,
  KG_PER_LB,
  SHOWN_LB_DECIMALS,
  toStoredKg,
} from "./load";
import { joinPair, pairTotal, toPair, typedNumber } from "./pair";

export type { BodyWeightUnit };

export const BODY_WEIGHT_UNITS = ["kg", "lb", "st"] as const satisfies readonly BodyWeightUnit[];

const LB_PER_ST = 14;

/** The units of a field; stones come with their pounds. */
export const bodyWeightFieldUnits = (unit: BodyWeightUnit): readonly string[] =>
  unit === "st" ? ["st", "lb"] : [unit];

/** The unit as a label names it. */
export const bodyWeightUnitLabel = (unit: BodyWeightUnit): string =>
  bodyWeightFieldUnits(unit).join(", ");

const toStones = (kg: number, mode?: RoundingMode) =>
  toPair(kg / KG_PER_LB, LB_PER_ST, SHOWN_LB_DECIMALS, mode);

/** Kilograms as stored → the text of a field in `unit`. */
export function bodyWeightText(kg: number | null | undefined, unit: BodyWeightUnit): string {
  if (kg === null || kg === undefined) {
    return "";
  }
  if (unit === "st") {
    const { whole, rest } = toStones(kg);
    return joinPair(String(whole), String(rest));
  }
  return String(fromStoredKg(kg, unit));
}

/** The text of a field in `unit` → kilograms to store; null when it isn't a weight. */
export function bodyWeightKg(text: string, unit: BodyWeightUnit): number | null {
  if (unit === "st") {
    const pounds = pairTotal(text, LB_PER_ST, BODY_WEIGHT_INPUT_DECIMALS);
    return pounds === null ? null : toStoredKg(pounds, "lb");
  }
  const value = typedNumber(text, BODY_WEIGHT_INPUT_DECIMALS);
  return value === null ? null : toStoredKg(value, unit);
}

/** "72.6 kg", "160 lb" or "11 st 6 lb"; `mode` rounds a limit inwards. */
export function formatBodyWeight(
  kg: number,
  unit: BodyWeightUnit,
  language: string,
  mode?: RoundingMode,
): string {
  const number = new Intl.NumberFormat(language, {
    maximumFractionDigits: BODY_WEIGHT_INPUT_DECIMALS,
  });
  if (unit === "st") {
    const { whole, rest } = toStones(kg, mode);
    return `${number.format(whole)} st ${number.format(rest)} lb`;
  }
  return `${number.format(fromStoredKg(kg, unit, mode))} ${unit}`;
}
