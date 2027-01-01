/** Body height is stored in centimetres and entered in centimetres or feet and inches (ADR-087). */
import type { MeasurementSystem } from "@fitvibe/contracts";
import { roundTo, type RoundingMode } from "../math/round";
import { joinPair, pairTotal, toPair, typedNumber } from "./pair";

/** Exact by definition (international inch). */
const CM_PER_INCH = 2.54;
const INCHES_PER_FOOT = 12;
const STORED_DECIMALS = 2;
const SHOWN_INCH_DECIMALS = 1;

export const heightUnits = (system: MeasurementSystem): readonly string[] =>
  system === "imperial" ? ["ft", "in"] : ["cm"];

const toFeet = (cm: number, mode?: RoundingMode) =>
  toPair(cm / CM_PER_INCH, INCHES_PER_FOOT, SHOWN_INCH_DECIMALS, mode);

/** Centimetres → the text of a field; a missing height is an empty field. */
export function heightText(cm: number | null, system: MeasurementSystem): string {
  if (cm === null) {
    return "";
  }
  if (system === "metric") {
    return String(roundTo(cm, SHOWN_INCH_DECIMALS));
  }
  const { whole, rest } = toFeet(cm);
  return joinPair(String(whole), String(rest));
}

/** The text of a field → centimetres to store; null when it isn't a height. */
export function heightCm(text: string, system: MeasurementSystem): number | null {
  if (system === "metric") {
    return typedNumber(text, STORED_DECIMALS);
  }
  const inches = pairTotal(text, INCHES_PER_FOOT, STORED_DECIMALS);
  return inches === null ? null : roundTo(inches * CM_PER_INCH, STORED_DECIMALS);
}

/** "175 cm" or "5 ft 9 in"; `mode` rounds a limit inwards. */
export function formatHeight(
  cm: number,
  system: MeasurementSystem,
  language: string,
  mode?: RoundingMode,
): string {
  const number = new Intl.NumberFormat(language, { maximumFractionDigits: STORED_DECIMALS });
  if (system === "metric") {
    return `${number.format(cm)} cm`;
  }
  const { whole, rest } = toFeet(cm, mode);
  return `${number.format(whole)} ft ${number.format(rest)} in`;
}
