import { describe, expect, it } from "vitest";
import {
  correctionDraft,
  correctionRequest,
  correctionTime,
  type ExerciseDraft,
} from "../../../../apps/frontend/src/lib/sessions/correction";
import { EMPTY_SET_INPUTS } from "../../../../apps/frontend/src/lib/forms/setMetrics";
import type {
  SessionExercise,
  SessionExerciseSet,
  SessionWithExercises,
} from "../../../../apps/frontend/src/services/sessionApi";

const target = { reps: 5, weight_kg: 100 };
const set = (id: string, over: Partial<SessionExerciseSet> = {}): SessionExerciseSet => ({
  id,
  order_index: 1,
  status: "completed",
  source: "prescribed",
  planned: target,
  reps: 5,
  weight_kg: 100,
  ...over,
});
const exercise = (
  id: string,
  sets: SessionExerciseSet[],
  over: Partial<SessionExercise> = {},
): SessionExercise => ({
  id,
  session_id: "s",
  exercise_id: `catalog-${id}`,
  exercise_name: id,
  order_index: 1,
  status: "planned",
  source: "prescribed",
  sets,
  ...over,
});
const session = (exercises: SessionExercise[], over = {}): SessionWithExercises => ({
  id: "s",
  owner_id: "me",
  planned_at: "2026-12-01T08:00:00.000Z",
  planned_duration_min: 60,
  status: "completed",
  visibility: "private",
  exercises,
  ...over,
});
const draftOf = (value: SessionWithExercises, unit: "kg" | "lb" = "kg") =>
  correctionDraft(value, () => ({ load: unit, distance: "m" }), "Exercise");

describe("workout correction", () => {
  const stored = session([
    exercise("squat", [
      set("done"),
      set("skipped", { status: "skipped", reps: null, weight_kg: null }),
      set("extra", { source: "added", planned: null }),
    ]),
    exercise("row", [set("logged", { planned: null })]),
    exercise("circuit", [set("round", { planned: null })], { block_id: "b" }),
  ]);

  it("asks for nothing when nothing changed, also with a load shown in pounds", () => {
    expect(correctionRequest(stored, draftOf(stored), "kg")).toEqual({});
    expect(correctionRequest(stored, draftOf(stored, "lb"), "lb")).toEqual({});
  });

  it("keeps planned work and blocks, and lets the rest be removed", () => {
    const [squat, row, circuit] = draftOf(stored);
    expect(squat.removable).toBe(false);
    expect(squat.sets.map(({ removable }) => removable)).toEqual([false, false, true]);
    expect([row.removable, circuit.removable, circuit.sets[0].removable]).toEqual([
      true,
      false,
      false,
    ]);
  });

  it("sends only what differs", () => {
    const [squat, , circuit] = draftOf(stored);
    const newSet = (reps: string) => ({
      key: reps,
      stored: null,
      done: true,
      removable: true,
      inputs: { ...EMPTY_SET_INPUTS, reps },
    });
    const changed: ExerciseDraft[] = [
      {
        ...squat,
        sets: [
          { ...squat.sets[0], done: false },
          { ...squat.sets[1], done: true, inputs: { ...EMPTY_SET_INPUTS, reps: "4" } },
          newSet("9"),
          newSet(""),
        ],
      },
      circuit,
      { ...squat, rowId: null, exerciseId: "press", sets: [newSet("6")] },
    ];
    expect(correctionRequest(stored, changed, "kg")).toEqual({
      sets: [
        { id: "done", status: "skipped" },
        expect.objectContaining({ id: "skipped", status: "completed", reps: 4, weight_kg: null }),
      ],
      added_sets: [expect.objectContaining({ exercise_row_id: "squat", reps: 9 })],
      added_exercises: [
        { exercise_id: "press", sets: [expect.objectContaining({ reps: 6, weight_kg: null })] },
      ],
      removed_set_ids: ["extra"],
      removed_exercise_row_ids: ["row"],
    });
  });

  it("keeps an untouched load exact when another value of the set changes in pounds", () => {
    const [squat, ...others] = draftOf(stored, "lb");
    const [done, ...sets] = squat.sets;
    const corrected = { ...done, inputs: { ...done.inputs, reps: "3" } };
    expect(
      correctionRequest(stored, [{ ...squat, sets: [corrected, ...sets] }, ...others], "lb").sets,
    ).toEqual([expect.objectContaining({ id: "done", reps: 3, weight_kg: 100 })]);
  });

  it("shows the length without pauses, or the plan's for a workout that wasn't timed", () => {
    const times = {
      started_at: "2026-12-02T08:00:00.000Z",
      completed_at: "2026-12-02T08:47:00.000Z",
      paused_seconds: 120,
    };
    expect(correctionTime(session([], times)).length).toBe("45");
    expect(correctionTime(session([])).length).toBe("60");
  });
});
