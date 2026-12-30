/**
 * Body weight is stored in kilograms (two decimals) and entered and shown in the
 * athlete's unit: kilograms, pounds, or stones and pounds (ADR-082).
 */
import type { BodyWeightUnit } from "@fitvibe/contracts";
import { roundTo, type RoundingMode } from "../math/round";
import {
  BODY_WEIGHT_INPUT_DECIMALS,
  fromStoredKg,
  KG_PER_LB,
  SHOWN_LB_DECIMALS,
  toStoredKg,
} from "./load";

export type { BodyWeightUnit };

export const BODY_WEIGHT_UNITS = ["kg", "lb", "st"] as const satisfies readonly BodyWeightUnit[];

const LB_PER_ST = 14;

/** Joins stones and pounds in a field's text: "11/6.5" is 11 st 6.5 lb. */
const STONES_SEPARATOR = "/";

const DECIMAL_NUMBER = /^\d+(?:\.(\d+))?$/;

/** The unit as a label names it; stones come with their pounds. */
export const bodyWeightUnitLabel = (unit: BodyWeightUnit): string =>
  unit === "st" ? "st, lb" : unit;

export function splitStones(text: string): { stones: string; pounds: string } {
  const [stones = "", pounds = ""] = text.split(STONES_SEPARATOR);
  return { stones, pounds };
}

export const joinStones = (stones: string, pounds: string): string =>
  stones || pounds ? `${stones}${STONES_SEPARATOR}${pounds}` : "";

/** Rounds the pounds before splitting, so 13.97 lb becomes the next stone, not "14 lb". */
function toStones(kg: number, mode?: RoundingMode): { stones: number; pounds: number } {
  const total = roundTo(kg / KG_PER_LB, SHOWN_LB_DECIMALS, mode);
  const stones = Math.floor(total / LB_PER_ST);
  return { stones, pounds: roundTo(total - stones * LB_PER_ST, SHOWN_LB_DECIMALS) };
}

/** Kilograms as stored → the text of a field in `unit`. */
export function bodyWeightText(kg: number | null | undefined, unit: BodyWeightUnit): string {
  if (kg === null || kg === undefined) {
    return "";
  }
  if (unit === "st") {
    const { stones, pounds } = toStones(kg);
    return joinStones(String(stones), String(pounds));
  }
  return String(fromStoredKg(kg, unit));
}

/** A typed number with at most the accepted decimals; null for anything else. */
function typedNumber(text: string, decimals: number): number | null {
  const match = DECIMAL_NUMBER.exec(text.trim());
  return match && (match[1]?.length ?? 0) <= decimals ? Number(text) : null;
}

/** The text of a field in `unit` → kilograms to store; null when it isn't a weight. */
export function bodyWeightKg(text: string, unit: BodyWeightUnit): number | null {
  if (unit !== "st") {
    const value = typedNumber(text, BODY_WEIGHT_INPUT_DECIMALS);
    return value === null ? null : toStoredKg(value, unit);
  }
  const { stones, pounds } = splitStones(text);
  if (!stones && !pounds) {
    return null;
  }
  const wholeStones = typedNumber(stones || "0", 0);
  const restPounds = typedNumber(pounds || "0", BODY_WEIGHT_INPUT_DECIMALS);
  return wholeStones === null || restPounds === null || restPounds >= LB_PER_ST
    ? null
    : toStoredKg(wholeStones * LB_PER_ST + restPounds, "lb");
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
    const { stones, pounds } = toStones(kg, mode);
    return `${number.format(stones)} st ${number.format(pounds)} lb`;
  }
  return `${number.format(fromStoredKg(kg, unit, mode))} ${unit}`;
}
