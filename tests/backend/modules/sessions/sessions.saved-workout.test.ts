import { asSavedWorkout } from "../../../../apps/backend/src/modules/sessions/sessions.normalization.js";
import type {
  SessionExerciseSet,
  SessionWithExercises,
} from "../../../../apps/backend/src/modules/sessions/sessions.types.js";

const SAVED = "2026-12-01T10:00:00.000Z";
const LATER = "2026-12-01T11:00:00.000Z";
const EARLIER = "2026-12-01T09:00:00.000Z";

const set = (overrides: Partial<SessionExerciseSet>) =>
  ({
    id: "set",
    order_index: 1,
    status: "planned",
    source: "prescribed",
    planned: { reps: 5 },
    created_at: EARLIER,
    ...overrides,
  }) as SessionExerciseSet;

const session = {
  id: "session-1",
  exercises: [
    // Added while training, before everything else.
    { id: "now", order_index: 1, source: "added", created_at: LATER, sets: [set({})] },
    {
      id: "squat",
      order_index: 2,
      source: "prescribed",
      created_at: EARLIER,
      sets: [
        set({ id: "a", status: "skipped" }),
        set({ id: "b", order_index: 2, status: "completed", reps: 3 }),
        set({ id: "c", order_index: 3, source: "added", created_at: LATER }),
      ],
    },
    { id: "kept", order_index: 3, source: "added", created_at: EARLIER, sets: [] },
  ],
} as unknown as SessionWithExercises;

describe("asSavedWorkout (ADR-052 §3)", () => {
  it("leaves out what was added after saving and restores skipped sets", () => {
    const saved = asSavedWorkout(session, SAVED, { withResults: false });
    expect(saved.exercises.map(({ id, order_index }) => [id, order_index])).toEqual([
      ["squat", 1],
      ["kept", 2],
    ]);
    expect(saved.exercises[0].sets).toEqual([
      expect.objectContaining({ id: "a", status: "planned", planned: { reps: 5 } }),
      expect.objectContaining({ id: "b", status: "planned", reps: null }),
    ]);
  });

  it("keeps results for the owner's copy", () => {
    const saved = asSavedWorkout(session, new Date(SAVED), { withResults: true });
    expect(saved.exercises[0].sets[1]).toMatchObject({ status: "completed", reps: 3 });
  });
});
