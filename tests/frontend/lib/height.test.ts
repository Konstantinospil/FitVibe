import { describe, expect, it } from "vitest";
import { formatHeight, heightCm, heightText } from "../../../apps/frontend/src/lib/units/height";

describe("height (ADR-084)", () => {
  it("turns what was typed into centimetres", () => {
    expect(heightCm("175", "metric")).toBe(175);
    expect(heightCm("5/9", "imperial")).toBe(175.26);
    expect(heightCm("6/", "imperial")).toBe(182.88);
    expect(heightCm("5/12", "imperial")).toBeNull();
    expect(heightCm("", "metric")).toBeNull();
  });

  it("shows centimetres in the athlete's units, never 12 inches", () => {
    expect(heightText(175.26, "imperial")).toBe("5/9");
    expect(heightText(182.87, "imperial")).toBe("6/0");
    expect(heightText(175.26, "metric")).toBe("175.3");
    expect(heightText(null, "imperial")).toBe("");
  });

  it("offers limits that the server accepts", () => {
    expect(formatHeight(120, "imperial", "en", "up")).toBe("3 ft 11.3 in");
    expect(formatHeight(230, "imperial", "en", "down")).toBe("7 ft 6.5 in");
    expect(formatHeight(230, "metric", "en", "down")).toBe("230 cm");
  });
});
