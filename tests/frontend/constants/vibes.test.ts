import { describe, expect, it } from "vitest";
import { isVibeKey, VIBE_KEYS } from "../../src/constants/vibes";
import { workoutVibes } from "../../src/lib/workouts/workoutQuery";

describe("vibes", () => {
  it("knows the six Vibes", () => {
    expect(VIBE_KEYS).toHaveLength(6);
    expect(isVibeKey("agility")).toBe(true);
    expect(isVibeKey("balance")).toBe(false);
  });

  it("shows a workout's Vibes once and in their usual order", () => {
    expect(workoutVibes(["regeneration", "strength", "regeneration"])).toEqual([
      "strength",
      "regeneration",
    ]);
  });
});
