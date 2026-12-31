import type { MeasurementAttribute, MeasurementCategory } from "../../services/measurementsApi";
import { roundTo, type RoundingMode } from "../math/round";
import {
  bodyWeightFieldUnits,
  bodyWeightKg,
  formatBodyWeight,
  type BodyWeightUnit,
} from "../units/bodyWeight";
import { formatHeight, heightCm, heightUnits } from "../units/height";
import { KG_PER_LB, SHOWN_LB_DECIMALS, type LoadUnit, type MeasurementSystem } from "../units/load";

/** Catalogue granularity codes that read better as a symbol. */
const UNIT_SYMBOLS: Readonly<Record<string, string>> = { pct: "%", sec: "s", ratio: "" };

/** Recorded values keep up to two decimals on screen. */
const VALUE_DECIMALS = 2;
/** Values are stored with four decimals (`value_number`, numeric(14,4)). */
const STORED_DECIMALS = 4;

/** The athlete's units, as `useLoadUnit` returns them. */
export interface AthleteUnits {
  unit: LoadUnit;
  bodyWeight: BodyWeightUnit;
  system: MeasurementSystem;
}

/** The catalogue's body height; other lengths are in inches, not feet. */
const HEIGHT_KEY = "height_cm";

/** What decides how a value is shown: its kind, and whether it is a height, a body or a lift. */
export interface MeasurementKind extends Pick<
  MeasurementAttribute,
  "key" | "unitType" | "granularity"
> {
  category: MeasurementCategory;
}

interface Scale {
  symbol: string;
  /** One of this unit in the definition's metric unit. */
  size: number;
  decimals: number;
}

/** Yard, inch and mile are exact by definition (international yard). */
const IMPERIAL_LENGTHS: Readonly<Record<string, Scale>> = {
  mm: { symbol: "in", size: 25.4, decimals: VALUE_DECIMALS },
  cm: { symbol: "in", size: 2.54, decimals: VALUE_DECIMALS },
  m: { symbol: "yd", size: 0.9144, decimals: VALUE_DECIMALS },
  km: { symbol: "mi", size: 1.609344, decimals: VALUE_DECIMALS },
};

/** Kilograms follow the weight units: "bio" weighs a body, "perf" a lift. */
function weightUnit(kind: MeasurementKind, units: AthleteUnits): BodyWeightUnit | null {
  if (kind.unitType !== "weight" || kind.granularity !== "kg") {
    return null;
  }
  return kind.category === "bio" ? units.bodyWeight : units.unit;
}

function scaleFor(kind: MeasurementKind, units: AthleteUnits): Scale {
  if (weightUnit(kind, units) === "lb") {
    return { symbol: "lb", size: KG_PER_LB, decimals: SHOWN_LB_DECIMALS };
  }
  const imperial =
    kind.unitType === "length" && units.system === "imperial"
      ? IMPERIAL_LENGTHS[kind.granularity]
      : undefined;
  return (
    imperial ?? {
      symbol: UNIT_SYMBOLS[kind.granularity] ?? kind.granularity,
      size: 1,
      decimals: VALUE_DECIMALS,
    }
  );
}

const inStones = (kind: MeasurementKind, units: AthleteUnits): boolean =>
  weightUnit(kind, units) === "st";

const inFeet = (kind: MeasurementKind, units: AthleteUnits): boolean =>
  kind.key === HEIGHT_KEY && kind.granularity === "cm" && units.system === "imperial";

/** The two units of a value entered as stones and pounds or feet and inches; null for others. */
export function pairedUnits(kind: MeasurementKind, units: AthleteUnits): readonly string[] | null {
  if (inStones(kind, units)) {
    return bodyWeightFieldUnits("st");
  }
  return inFeet(kind, units) ? heightUnits("imperial") : null;
}

/** The unit in which the athlete enters and sees a measurement; stored values are metric. */
export function measurementUnit(kind: MeasurementKind, units: AthleteUnits): string {
  return pairedUnits(kind, units)?.join(", ") ?? scaleFor(kind, units).symbol;
}

/** A stored value in the athlete's unit; `mode` rounds a limit inwards. */
export function formatMeasurement(
  kind: MeasurementKind,
  value: number,
  units: AthleteUnits,
  language: string,
  mode?: RoundingMode,
): string {
  if (inStones(kind, units)) {
    return formatBodyWeight(value, "st", language, mode);
  }
  if (inFeet(kind, units)) {
    return formatHeight(value, "imperial", language, mode);
  }
  const { symbol, size, decimals } = scaleFor(kind, units);
  const number = new Intl.NumberFormat(language, { maximumFractionDigits: decimals });
  // Only a converted limit needs rounding inwards.
  const shown = size === 1 ? value : roundTo(value / size, decimals, mode);
  return [number.format(shown), symbol].filter(Boolean).join(" ");
}

/** What the athlete typed → the metric value to store; null when it isn't a number. */
export function toStoredMeasurement(
  kind: MeasurementKind,
  text: string,
  units: AthleteUnits,
): number | null {
  if (inStones(kind, units)) {
    return bodyWeightKg(text, "st");
  }
  if (inFeet(kind, units)) {
    return heightCm(text, "imperial");
  }
  const value = text.trim() === "" ? Number.NaN : Number(text);
  const { size } = scaleFor(kind, units);
  if (!Number.isFinite(value)) {
    return null;
  }
  return size === 1 ? value : roundTo(value * size, STORED_DECIMALS);
}

export function formatMeasuredOn(measuredAt: string, language: string): string {
  return new Intl.DateTimeFormat(language, { dateStyle: "medium" }).format(new Date(measuredAt));
}
