import { describe, expect, it } from "vitest";
import {
  profileChanges,
  profileForm,
  profileSaveProblem,
  weightInput,
  type ProfileForm,
} from "../../../../apps/frontend/src/lib/account/profileChanges";
import type { UserProfile } from "../../../../apps/frontend/src/services/accountApi";

const profile: UserProfile = {
  id: "u1",
  username: "athlete",
  displayName: "Athlete",
  alias: "athlete",
  bio: "Training",
  weight: 75,
  fitnessLevel: "intermediate",
  trainingFrequency: "rarely",
};

const edit = (changes: Partial<ProfileForm>, unit: "kg" | "lb" = "kg", stored = profile) =>
  profileChanges(stored, { ...profileForm(stored, unit), ...changes }, unit);

describe("profile changes (FR-009, #349)", () => {
  it("sends nothing the athlete left alone", () => {
    expect(edit({})).toEqual({ changes: {} });
    // Shown rounded in pounds: untouched, the stored kilograms stay exact.
    expect(edit({ displayName: "New" }, "lb")).toEqual({ changes: { displayName: "New" } });
  });

  it("sends each edited field, trimmed, with the weight's unit", () => {
    expect(
      edit({
        alias: " new-alias ",
        bio: "",
        weight: "80.5",
        fitnessLevel: "elite",
        trainingFrequency: "5_plus_per_week",
      }),
    ).toEqual({
      changes: {
        alias: "new-alias",
        bio: "",
        weight: 80.5,
        weightUnit: "kg",
        fitnessLevel: "elite",
        trainingFrequency: "5_plus_per_week",
      },
    });
    expect(edit({ weight: "170" }, "lb")).toEqual({
      changes: { weight: 170, weightUnit: "lb" },
    });
  });

  it("lets an account keep an alias longer than Settings allows", () => {
    const long = { ...profile, alias: "a".repeat(40) };
    expect(edit({ bio: "New" }, "kg", long)).toEqual({ changes: { bio: "New" } });
  });

  it.each<[string, Partial<ProfileForm>, string]>([
    ["an empty display name", { displayName: "  " }, "displayName"],
    ["a display name that is too long", { displayName: "a".repeat(121) }, "displayName"],
    ["a short alias", { alias: "ab" }, "alias"],
    ["a long alias", { alias: "a".repeat(33) }, "alias"],
    ["an alias with spaces", { alias: "two words" }, "alias"],
    ["a bio that is too long", { bio: "a".repeat(501) }, "bio"],
    ["a weight below the range", { weight: "19.99" }, "weight"],
    ["a weight above the range", { weight: "400.01" }, "weight"],
    ["a weight with three decimals", { weight: "80.123" }, "weight"],
    ["a removed weight", { weight: "" }, "weight"],
  ])("explains %s", (_name, changes, field) => {
    expect(edit(changes)).toMatchObject({
      problem: { messageKey: `settings.profile.errors.${field}` },
    });
  });

  it("names the weight range in the athlete's unit", () => {
    expect(edit({ weight: "40" }, "lb")).toMatchObject({
      problem: { values: { min: 44.1, max: 881.84, unit: "lb" } },
    });
  });

  it("shows a stored weight in the athlete's unit, or nothing", () => {
    expect(weightInput(75, "lb")).toBe("165.35");
    expect(weightInput(75.5, "kg")).toBe("75.5");
    expect(weightInput(null, "kg")).toBe("");
  });

  it("falls back to the general text for an unexpected refusal", () => {
    expect(profileSaveProblem(null)).toEqual({ messageKey: "settings.profile.saveError" });
  });
});
