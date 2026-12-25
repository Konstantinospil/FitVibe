import type { MeasurementAttribute } from "../../services/measurementsApi";

/** Catalogue granularity codes that read better as a symbol. */
const UNIT_SYMBOLS: Readonly<Record<string, string>> = { pct: "%", sec: "s", ratio: "" };

/** Recorded values keep up to two decimals on screen. */
const VALUE_DECIMALS = 2;

/** The unit a definition is recorded in; values are never converted (US-21.2-AC03). */
export function measurementUnit(attribute: Pick<MeasurementAttribute, "granularity">): string {
  return UNIT_SYMBOLS[attribute.granularity] ?? attribute.granularity;
}

export function formatMeasurement(
  attribute: Pick<MeasurementAttribute, "granularity">,
  value: number,
  language: string,
): string {
  const number = new Intl.NumberFormat(language, { maximumFractionDigits: VALUE_DECIMALS });
  return [number.format(value), measurementUnit(attribute)].filter(Boolean).join(" ");
}

export function formatMeasuredOn(measuredAt: string, language: string): string {
  return new Intl.DateTimeFormat(language, { dateStyle: "medium" }).format(new Date(measuredAt));
}

/** The range the server accepts, in the definition's own unit. */
export function measurementRange(attribute: MeasurementAttribute): {
  min: number | null;
  max: number | null;
} {
  return attribute.measurementSystem === "imperial"
    ? { min: attribute.minValueImperial, max: attribute.maxValueImperial }
    : { min: attribute.minValueMetric, max: attribute.maxValueMetric };
}
