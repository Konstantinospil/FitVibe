import { describe, expect, it } from "vitest";
import { TRAINING_DATA_CONFIG } from "../../../apps/frontend/src/config/trainingSurfaces";
import { isValidWorkoutName } from "../../../apps/frontend/src/lib/workouts/workoutName";

describe("isValidWorkoutName (ADR-052, ADR-055)", () => {
  const { workoutNameMinLength: min, workoutNameMaxLength: max } = TRAINING_DATA_CONFIG;

  it("accepts names within the bounds once trimmed", () => {
    expect(isValidWorkoutName("a".repeat(min))).toBe(true);
    expect(isValidWorkoutName(`  ${"a".repeat(max)}  `)).toBe(true);
  });

  it("refuses names that are too short or too long once trimmed", () => {
    expect(isValidWorkoutName(` ${"a".repeat(min - 1)} `)).toBe(false);
    expect(isValidWorkoutName("a".repeat(max + 1))).toBe(false);
    expect(isValidWorkoutName("   ")).toBe(false);
  });
});
