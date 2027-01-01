import catalogue from "../../../../apps/backend/src/db/fixtures/global-exercises.json";
import {
  DISTANCE_FAMILIES,
  distanceFamilyOf,
} from "../../../../apps/backend/src/modules/points/distance-families.js";

describe("distance families of the badges", () => {
  const byId = new Map(catalogue.map((exercise) => [exercise.id, exercise]));

  it("names only global exercises that measure a distance, each once", () => {
    const ids = Object.values(DISTANCE_FAMILIES).flat();
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.filter((id) => byId.get(id)?.measure !== "distance_duration")).toEqual([]);
  });

  it.each([
    ["Run", "run"],
    ["Cycle", "ride"],
    ["Indoor Row", "row"],
    ["Hike", undefined],
  ])("counts %s for %s", (name, family) => {
    expect(distanceFamilyOf(catalogue.find((exercise) => exercise.name === name)?.id)).toBe(family);
  });

  it("counts no exercise without an id", () => {
    expect(distanceFamilyOf(null)).toBeUndefined();
  });
});
