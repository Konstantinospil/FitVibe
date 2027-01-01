import { describe, expect, it } from "vitest";
import {
  EMPTY_SET_INPUTS,
  invalidMetric,
  isBlankSet,
  labelKeyFor,
  pickTargetValues,
  SET_METRIC_FIELDS,
  distanceInUnit,
  setFieldsFor,
  toEditedValues,
  toMetricInputs,
  toMetricValues,
} from "../../../apps/frontend/src/lib/forms/setMetrics";

const KG = { load: "kg", distance: "m" } as const;
const LB = { load: "lb", distance: "mi" } as const;

const inputs = (values: Partial<typeof EMPTY_SET_INPUTS>) => ({ ...EMPTY_SET_INPUTS, ...values });

describe("set metrics", () => {
  it("accepts blank fields and valid values", () => {
    expect(invalidMetric(EMPTY_SET_INPUTS)).toBeNull();
    expect(invalidMetric(inputs({ reps: "8", weight_kg: "62.5", rpe: "10" }))).toBeNull();
  });

  it("rejects fractions where whole numbers are needed, negatives, and RPE outside 1 to 10", () => {
    expect(invalidMetric(inputs({ reps: "8.5" }))).toBe("reps");
    expect(invalidMetric(inputs({ weight_kg: "-1" }))).toBe("weight_kg");
    expect(invalidMetric(inputs({ distance_m: "abc" }))).toBe("distance_m");
    expect(invalidMetric(inputs({ rpe: "0" }))).toBe("rpe");
    expect(invalidMetric(inputs({ rpe: "11" }))).toBe("rpe");
  });

  it("checks only the fields it is given", () => {
    const repsOnly = SET_METRIC_FIELDS.filter(({ metric }) => metric === "reps");
    expect(invalidMetric(inputs({ rpe: "11" }), repsOnly)).toBeNull();
  });

  it("treats a set without values as blank", () => {
    expect(isBlankSet(inputs({ reps: "  " }))).toBe(true);
    expect(isBlankSet(inputs({ reps: "1" }))).toBe(false);
  });

  it("converts between inputs and values, blank as null", () => {
    expect(toMetricValues(inputs({ reps: "5", weight_kg: "100" }), KG)).toEqual({
      reps: 5,
      weight_kg: 100,
      duration_sec: null,
      distance_m: null,
      rpe: null,
      heart_rate_bpm: null,
    });
    expect(toMetricInputs({ reps: 5, weight_kg: null, rpe: 0 }, KG)).toEqual(
      inputs({ reps: "5", rpe: "0" }),
    );
    expect(toMetricInputs(null, KG)).toEqual(EMPTY_SET_INPUTS);
  });

  it("enters and shows load in pounds but sends kilograms", () => {
    // 225 lb = 102.0582833 kg, stored to two decimals.
    expect(toMetricValues(inputs({ weight_kg: "225" }), LB).weight_kg).toBe(102.06);
    // 100 kg = 220.46 lb, shown to one decimal.
    expect(toMetricInputs({ weight_kg: 100 }, LB).weight_kg).toBe("220.5");
    // A blank load stays blank in either unit.
    expect(toMetricValues(inputs({ reps: "5" }), LB).weight_kg).toBeNull();
  });

  it("labels load with the athlete's unit", () => {
    const load = SET_METRIC_FIELDS.find(({ metric }) => metric === "weight_kg")!;
    const reps = SET_METRIC_FIELDS.find(({ metric }) => metric === "reps")!;
    expect(labelKeyFor(load, KG)).toBe("logSurface.fields.weight");
    expect(labelKeyFor(load, LB)).toBe("logSurface.fields.weightLb");
    expect(labelKeyFor(reps, LB)).toBe("workoutEditor.fields.repetitions");
  });

  it("validates an optional heart rate as a whole number from 20 to 250", () => {
    expect(invalidMetric(inputs({ heart_rate_bpm: "" }))).toBeNull();
    expect(invalidMetric(inputs({ heart_rate_bpm: "148" }))).toBeNull();
    expect(invalidMetric(inputs({ heart_rate_bpm: "19" }))).toBe("heart_rate_bpm");
    expect(invalidMetric(inputs({ heart_rate_bpm: "251" }))).toBe("heart_rate_bpm");
    expect(invalidMetric(inputs({ heart_rate_bpm: "140.5" }))).toBe("heart_rate_bpm");
    expect(toMetricValues(inputs({ heart_rate_bpm: "148" }), KG).heart_rate_bpm).toBe(148);
  });

  it("picks stored values as a target, without converting them or a heart rate", () => {
    // A completed set as stored, heart rate included.
    const stored = { reps: 5, weight_kg: 60.25, heart_rate_bpm: 150 };
    expect(pickTargetValues(stored)).toEqual({
      reps: 5,
      weight_kg: 60.25,
      duration_sec: null,
      distance_m: null,
      rpe: null,
    });
  });

  it("enters and shows distance in the exercise's unit but sends metres", () => {
    const km = { load: "kg", distance: "km" } as const;
    expect(toMetricValues(inputs({ distance_m: "5" }), km).distance_m).toBe(5000);
    expect(toMetricValues(inputs({ distance_m: "26.2" }), LB).distance_m).toBe(42164.81);
    expect(toMetricInputs({ distance_m: 5000 }, km).distance_m).toBe("5");
    expect(invalidMetric(inputs({ distance_m: "5.5" }))).toBeNull();
    const distance = SET_METRIC_FIELDS.find(({ metric }) => metric === "distance_m")!;
    expect(labelKeyFor(distance, km)).toBe("logSurface.fields.distanceAmount");
  });

  it("keeps an untouched distance and load exact", () => {
    const stored = { weight_kg: 100, distance_m: 5003 };
    const shown = toMetricInputs(stored, LB);
    expect(shown.distance_m).toBe("3.11");
    expect(toEditedValues(shown, stored, LB)).toMatchObject(stored);
    expect(toEditedValues({ ...shown, distance_m: "3" }, stored, LB).distance_m).toBe(4828.03);
    expect(toEditedValues({ ...shown, distance_m: "" }, stored, LB).distance_m).toBeNull();
  });

  it("converts a stored distance to a new unit but keeps a typed number", () => {
    expect(distanceInUnit("5000", 5000, "m", "km")).toBe("5");
    expect(distanceInUnit("5", 5000, "m", "km")).toBe("5");
    expect(distanceInUnit("5", null, "m", "km")).toBe("5");
    expect(distanceInUnit("", null, "m", "km")).toBe("");
  });
});

describe("fields that suit an exercise (US-2.11-AC01)", () => {
  const always = ["rpe", "heart_rate_bpm"];
  it.each([
    ["distance_duration", ["weight_kg", "duration_sec", "distance_m"]],
    ["duration", ["weight_kg", "duration_sec"]],
    ["repetition", ["reps", "weight_kg"]],
    ["result", []],
    [null, ["reps", "weight_kg", "duration_sec", "distance_m"]],
  ] as const)("%s", (measure, own) => {
    expect(setFieldsFor(measure).map(({ metric }) => metric)).toEqual([...own, ...always]);
  });
});
