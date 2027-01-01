import {
  loadGlobalWorkouts,
  toWorkoutStructure,
} from "../../../../apps/backend/src/db/fixtures/globalWorkouts.js";
import { normalizeSessionStructure } from "../../../../apps/backend/src/modules/sessions/sessions.blocks.js";
import { SESSION_DURATION_LIMITS } from "../../../../apps/backend/src/modules/sessions/sessions.schedule.js";
import { WORKOUT_NAME_LIMITS } from "../../../../apps/backend/src/modules/workouts/workouts.schemas.js";

describe("global workouts", () => {
  const workouts = loadGlobalWorkouts();
  const named = (name: string) => workouts.find((workout) => workout.name === name)!;

  it("has 50 workouts with unique names and ids", () => {
    expect(workouts).toHaveLength(50);
    expect(new Set(workouts.map(({ name }) => name.toLowerCase())).size).toBe(50);
    expect(new Set(workouts.map(({ id }) => id)).size).toBe(50);
  });

  it.each(workouts.map((workout) => [workout.name, workout] as const))("%s is valid", (_, item) => {
    expect(item.name.length).toBeLessThanOrEqual(WORKOUT_NAME_LIMITS.maxLength);
    expect(item.description).toBeTruthy();
    expect(item.planned_duration_min).toBeGreaterThanOrEqual(SESSION_DURATION_LIMITS.min);
    const { exercises, blocks } = toWorkoutStructure(item);
    expect(() => normalizeSessionStructure(exercises, blocks)).not.toThrow();
  });

  it("writes out sets, rounds and the times of an interval", () => {
    const targets = (name: string, index: number) =>
      toWorkoutStructure(named(name)).exercises[index].sets!.map(({ planned }) => planned);
    expect(targets("5×5 Strength, Session A", 0)).toEqual(
      Array.from({ length: 5 }, () => ({ reps: 5, rest_sec: 180 })),
    );
    expect(targets("Tabata Ride", 1)).toEqual(
      Array.from({ length: 8 }, () => ({ rpe: 10, duration_sec: 20, rest_sec: 10 })),
    );
  });

  it("refuses an exercise that isn't in the catalogue", () => {
    expect(() =>
      toWorkoutStructure({ ...named("Grace"), exercises: [{ exercise: "No such move" }] }),
    ).toThrow("No such move");
  });
});
