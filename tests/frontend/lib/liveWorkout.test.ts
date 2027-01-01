import { describe, expect, it } from "vitest";
import {
  activeSeconds,
  currentPosition,
  elapsedSeconds,
  exerciseSeconds,
  fieldsFor,
  formatClock,
  nextPosition,
  openPositions,
  restRemaining,
  setSeconds,
  summarize,
} from "../../../apps/frontend/src/lib/execution/liveWorkout";
import type {
  SessionBlock,
  SessionExercise,
  SessionExerciseSet,
  SessionWithExercises,
} from "../../../apps/frontend/src/services/sessionApi";

const set = (overrides: Partial<SessionExerciseSet>): SessionExerciseSet => ({
  id: "set",
  order_index: 1,
  status: "planned",
  source: "prescribed",
  planned: null,
  ...overrides,
});

const START = "2026-12-01T17:00:00.000Z";
const at = (seconds: number) => new Date(START).getTime() + seconds * 1000;

const session = (overrides: Partial<SessionWithExercises> = {}): SessionWithExercises => ({
  id: "session-1",
  owner_id: "user-1",
  planned_at: START,
  planned_duration_min: 60,
  status: "in_progress",
  visibility: "private",
  started_at: START,
  paused_at: null,
  paused_seconds: 0,
  exercises: [
    {
      id: "se-1",
      session_id: "session-1",
      exercise_name: "Back squat",
      order_index: 1,
      status: "planned",
      source: "prescribed",
      sets: [
        set({
          id: "a1",
          status: "completed",
          planned: { reps: 5, rest_sec: 90 },
          reps: 5,
          recorded_at: new Date(at(600)).toISOString(),
        }),
        set({ id: "a2", order_index: 2, planned: { reps: 5, weight_kg: 100 } }),
      ],
    },
    {
      id: "se-2",
      session_id: "session-1",
      exercise_name: "Lunge",
      order_index: 2,
      status: "skipped",
      source: "prescribed",
      sets: [set({ id: "b1" })],
    },
    {
      id: "se-3",
      session_id: "session-1",
      exercise_name: "Plank",
      order_index: 3,
      status: "planned",
      source: "added",
      sets: [set({ id: "c1", status: "skipped" }), set({ id: "c2", source: "added" })],
    },
  ],
  ...overrides,
});

describe("live workout position", () => {
  it("is the first set still planned, leaving out skipped exercises and sets", () => {
    const current = currentPosition(session());
    expect(current).toMatchObject({ set: { id: "a2" }, setNumber: 2, setCount: 2 });
    // se-2 is skipped and c1 is skipped, so the next set is c2.
    expect(nextPosition(session())).toMatchObject({ set: { id: "c2" }, setNumber: 2 });
  });

  it("takes a block's exercises in turn, round by round, before what follows (ADR-069)", () => {
    const [squat, , plank] = session().exercises;
    const member = (id: string, order_index: number) => ({
      ...squat,
      id,
      order_index,
      block_id: "block-1",
      sets: [1, 2].map((round) => set({ id: `${id}${round}`, order_index: round })),
    });
    const block = { id: "block-1", kind: "circuit" as const, name: null, rounds: 2 };
    const circuit = session({
      exercises: [member("a", 1), member("b", 2), { ...plank, order_index: 3 }],
      blocks: [{ ...block, work_sec: null, rest_sec: null, round_rest_sec: 60 }],
    });

    expect(openPositions(circuit).map((position) => position.set.id)).toEqual([
      "a1",
      "b1",
      "a2",
      "b2",
      "c2",
    ]);
    expect(currentPosition(circuit)?.block?.id).toBe("block-1");
  });

  it("is null when every set is recorded", () => {
    const done = session({ exercises: [] });
    expect(currentPosition(done)).toBeNull();
    expect(nextPosition(done)).toBeNull();
  });
});

describe("live workout fields (US-2.11-AC01)", () => {
  const metrics = (
    planned: SessionExerciseSet["planned"],
    measure?: SessionExercise["measure"],
    block?: SessionBlock,
  ) =>
    fieldsFor({
      set: set({ planned }),
      exercise: { ...session().exercises[0], measure },
      block,
    }).map(({ metric }) => metric);

  it("asks for the metrics the set has a target for, in display order", () => {
    expect(metrics({ weight_kg: 80, reps: 8 }, "repetition")).toEqual([
      "reps",
      "weight_kg",
      "heart_rate_bpm",
    ]);
    expect(metrics({ duration_sec: 60 }, "distance_duration")).toEqual([
      "duration_sec",
      "heart_rate_bpm",
    ]);
  });

  it.each([
    ["repetition", ["reps", "weight_kg"]],
    ["duration", ["duration_sec"]],
    ["distance_duration", ["duration_sec", "distance_m"]],
    ["result", []],
    [null, ["reps", "weight_kg"]],
  ] as const)("asks without a target for what %s measures", (measure, expected) => {
    // Rest alone is not a target.
    for (const planned of [null, { rest_sec: 60 }]) {
      expect(metrics(planned, measure)).toEqual([...expected, "heart_rate_bpm"]);
    }
  });

  it("keeps the time of an interval's round, whatever the exercise measures", () => {
    const interval = { id: "b", kind: "interval" } as SessionBlock;
    const target = { reps: 12, duration_sec: 40 };
    expect(metrics(target, "repetition", interval)).toEqual([
      "reps",
      "duration_sec",
      "heart_rate_bpm",
    ]);
    expect(metrics(target, "repetition")).toEqual(["reps", "heart_rate_bpm"]);
  });
});

describe("live workout timers", () => {
  it("counts training time without finished or current pauses", () => {
    expect(elapsedSeconds(session(), at(1200))).toBe(1200);
    expect(activeSeconds(session({ paused_seconds: 200 }), at(1200))).toBe(1000);
    expect(
      activeSeconds(
        session({ paused_seconds: 200, paused_at: new Date(at(1100)).toISOString() }),
        at(1200),
      ),
    ).toBe(900);
  });

  it("is zero before the start and never negative", () => {
    expect(elapsedSeconds(session({ started_at: null }), at(100))).toBe(0);
    expect(activeSeconds(session({ paused_seconds: 5000 }), at(100))).toBe(0);
  });

  it("counts down the rest, then counts the set's own time", () => {
    const value = session({ set_started_at: new Date(at(690)).toISOString() });
    expect([restRemaining(value, at(630)), setSeconds(value, at(630))]).toEqual([60, 0]);
    expect([restRemaining(value, at(700)), setSeconds(value, at(700))]).toEqual([0, 10]);
  });

  it("stops the set's time during a pause", () => {
    const paused = session({
      set_started_at: new Date(at(600)).toISOString(),
      paused_at: new Date(at(620)).toISOString(),
    });
    expect(setSeconds(paused, at(900))).toBe(20);
  });

  it("shows neither without a set timer", () => {
    expect([restRemaining(session(), at(630)), setSeconds(session(), at(630))]).toEqual([0, 0]);
  });

  it("formats minutes and seconds, and hours from one hour", () => {
    expect(formatClock(0)).toBe("0:00");
    expect(formatClock(65)).toBe("1:05");
    expect(formatClock(3725)).toBe("1:02:05");
    expect(formatClock(-4)).toBe("0:00");
  });
});

describe("live workout summary", () => {
  it("counts done, skipped, open and added sets", () => {
    expect(summarize(session())).toEqual({
      completedSets: 1,
      skippedSets: 1,
      // b1 belongs to a skipped exercise, so it is not left to do.
      remainingSets: 2,
      addedSets: 1,
      totalSets: 5,
      completedExercises: 0,
      totalExercises: 3,
      addedExercises: 1,
    });
  });
});

describe("progress through the exercises (#365)", () => {
  it("adds the recorded sets' time to the current one's", () => {
    const workout = session({ set_started_at: new Date(at(700)).toISOString() });
    workout.exercises[0].sets[0].work_sec = 45;
    expect(exerciseSeconds(workout, at(720))).toBe(65);
  });

  it("counts an exercise as done once nothing is open and something was done", () => {
    const workout = session();
    workout.exercises[0].sets[1].status = "skipped";
    expect(summarize(workout).completedExercises).toBe(1);
    // Every set skipped is not done.
    workout.exercises[0].sets[0].status = "skipped";
    expect(summarize(workout).completedExercises).toBe(0);
  });
});
