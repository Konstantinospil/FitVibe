import { describe, expect, it } from "vitest";
import {
  bodyWeightKg,
  bodyWeightText,
  formatBodyWeight,
} from "../../../apps/frontend/src/lib/units/bodyWeight";
import { joinPair, splitPair } from "../../../apps/frontend/src/lib/units/pair";

describe("body weight (ADR-087)", () => {
  it("turns what was typed into kilograms", () => {
    expect(bodyWeightKg("72.57", "kg")).toBe(72.57);
    expect(bodyWeightKg("160", "lb")).toBe(72.57);
    expect(bodyWeightKg("11/6", "st")).toBe(72.57);
  });

  it("takes an empty half of stones and pounds as zero", () => {
    expect(bodyWeightKg("12/", "st")).toBe(76.2);
    expect(bodyWeightKg("/160", "st")).toBeNull();
    expect(bodyWeightKg("/13", "st")).toBe(5.9);
  });

  it.each([
    ["", "kg"],
    ["80.123", "kg"],
    ["-80", "kg"],
    ["", "st"],
    ["11.5/0", "st"],
    ["11/14", "st"],
    ["11/-1", "st"],
  ] as const)("refuses %j in %s", (text, unit) => {
    expect(bodyWeightKg(text, unit)).toBeNull();
  });

  it("shows a stored weight in each unit", () => {
    expect(bodyWeightText(72.57, "kg")).toBe("72.57");
    expect(bodyWeightText(72.57, "lb")).toBe("160");
    expect(splitPair(bodyWeightText(72.57, "st"))).toEqual({ whole: "11", rest: "6" });
    expect(bodyWeightText(null, "st")).toBe("");
    expect(formatBodyWeight(72.57, "st", "en")).toBe("11 st 6 lb");
    expect(formatBodyWeight(72.57, "st", "de")).toBe("11 st 6 lb");
  });

  it("gives back every weight typed in stones, and never 14 pounds", () => {
    for (let stones = 4; stones < 40; stones += 1) {
      for (let tenths = 0; tenths < 140; tenths += 1) {
        const typed = joinPair(String(stones), String(tenths / 10));
        expect(bodyWeightText(bodyWeightKg(typed, "st"), "st")).toBe(typed);
      }
    }
  });
});
