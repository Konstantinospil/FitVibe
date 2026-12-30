import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  defaultDistanceUnit,
  fromStoredMetres,
  toStoredMetres,
} from "../../../apps/frontend/src/lib/units/distance";
import {
  distanceUnitFor,
  rememberDistanceUnit,
} from "../../../apps/frontend/src/lib/units/exerciseDistanceUnit";

const RUN = { id: "run-1", profile: "route" } as const;

describe("distance units (ADR-081)", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it("picks the unit from the exercise and the athlete's preference", () => {
    expect(defaultDistanceUnit("route", "metric")).toBe("km");
    expect(defaultDistanceUnit("route", "imperial")).toBe("mi");
    expect(defaultDistanceUnit("pool", "imperial")).toBe("yd");
    expect(defaultDistanceUnit("short", "metric")).toBe("m");
    expect(defaultDistanceUnit("erg", "imperial")).toBe("m");
    expect(defaultDistanceUnit(null, "metric")).toBe("m");
  });

  it("brings every whole yard, and miles and kilometres as typed, back unchanged", () => {
    for (let yards = 1; yards <= 2000; yards += 1) {
      expect(fromStoredMetres(toStoredMetres(yards, "yd"), "yd")).toBe(yards);
    }
    for (let hundredths = 1; hundredths <= 3000; hundredths += 1) {
      const distance = hundredths / 100;
      expect(fromStoredMetres(toStoredMetres(distance, "mi"), "mi")).toBe(distance);
      expect(fromStoredMetres(toStoredMetres(distance, "km"), "km")).toBe(distance);
    }
  });

  it("remembers a choice for that exercise only, until the default is chosen again", () => {
    rememberDistanceUnit(RUN, "metric", "m");
    expect(distanceUnitFor(RUN, "metric")).toBe("m");
    expect(distanceUnitFor({ id: "run-2", profile: "route" }, "metric")).toBe("km");

    rememberDistanceUnit(RUN, "metric", "km");
    expect(distanceUnitFor(RUN, "imperial")).toBe("mi");
  });

  it("ignores damaged storage", () => {
    for (const stored of ["not json", "null", '{"run-1":"furlong"}']) {
      localStorage.setItem("fitvibe:distance-units", stored);
      expect(distanceUnitFor(RUN, "metric")).toBe("km");
    }
  });
});
