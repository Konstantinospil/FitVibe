import { describe, expect, it } from "vitest";
import {
  formatMeasurement,
  measurementUnit,
  toStoredMeasurement,
  type AthleteUnits,
  type MeasurementKind,
} from "../../../apps/frontend/src/lib/measurements/format";

const METRIC: AthleteUnits = { unit: "kg", bodyWeight: "kg", system: "metric" };
/** Miles and stones, but kilogram plates. */
const BRITISH: AthleteUnits = { unit: "kg", bodyWeight: "st", system: "imperial" };
const AMERICAN: AthleteUnits = { unit: "lb", bodyWeight: "lb", system: "imperial" };

const kind = (
  category: MeasurementKind["category"],
  unitType: MeasurementKind["unitType"],
  granularity: string,
  key = "other",
): MeasurementKind => ({ category, key, unitType, granularity });
const BODY = kind("bio", "weight", "kg");
const SQUAT = kind("perf", "weight", "kg");
const WAIST = kind("bio", "length", "cm");
const HEIGHT = kind("bio", "length", "cm", "height_cm");
const RUN = kind("perf", "length", "m");

describe("measurements in the athlete's units (ADR-087)", () => {
  it.each([
    [BODY, METRIC, 72.57, "72.57 kg"],
    [BODY, BRITISH, 72.57, "11 st 6 lb"],
    [BODY, AMERICAN, 72.57, "160 lb"],
    // A lift never shows in stones.
    [SQUAT, BRITISH, 100, "100 kg"],
    [SQUAT, AMERICAN, 100, "220.5 lb"],
    [WAIST, METRIC, 82, "82 cm"],
    [WAIST, BRITISH, 82, "32.28 in"],
    [HEIGHT, METRIC, 175.26, "175.26 cm"],
    [HEIGHT, AMERICAN, 175.26, "5 ft 9 in"],
    [RUN, AMERICAN, 2400, "2,624.67 yd"],
    [kind("bio", "percentage", "pct"), AMERICAN, 18, "18 %"],
    // Minutes, not metres: the kind decides, not the letter.
    [kind("perf", "time", "m"), AMERICAN, 12, "12 m"],
  ])("%o for %o", (definition, units, value, shown) => {
    expect(formatMeasurement(definition, value, units, "en")).toBe(shown);
  });

  it("turns what was typed into metric", () => {
    expect(toStoredMeasurement(WAIST, "32", AMERICAN)).toBe(81.28);
    expect(toStoredMeasurement(SQUAT, "225", AMERICAN)).toBe(102.0583);
    expect(toStoredMeasurement(BODY, "11/6", BRITISH)).toBe(72.57);
    expect(toStoredMeasurement(HEIGHT, "5/9", AMERICAN)).toBe(175.26);
    expect(toStoredMeasurement(HEIGHT, "175", METRIC)).toBe(175);
    expect(toStoredMeasurement(WAIST, "82", METRIC)).toBe(82);
    expect(toStoredMeasurement(WAIST, "", AMERICAN)).toBeNull();
  });

  it("offers limits that the server accepts", () => {
    expect(formatMeasurement(WAIST, 40, AMERICAN, "en", "up")).toBe("15.75 in");
    expect(formatMeasurement(WAIST, 160, AMERICAN, "en", "down")).toBe("62.99 in");
    expect(formatMeasurement(BODY, 400, BRITISH, "en", "down")).toBe("62 st 13.8 lb");
  });

  it("names the unit of a field", () => {
    expect(measurementUnit(BODY, BRITISH)).toBe("st, lb");
    expect(measurementUnit(HEIGHT, AMERICAN)).toBe("ft, in");
    expect(measurementUnit(WAIST, AMERICAN)).toBe("in");
  });
});
