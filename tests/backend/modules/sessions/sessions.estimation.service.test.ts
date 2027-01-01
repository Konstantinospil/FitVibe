import { estimateSessionComposition } from "../../../../apps/backend/src/modules/sessions/sessions.estimation.service.js";
import type { SessionWithExercises } from "../../../../apps/backend/src/modules/sessions/sessions.types.js";

const baseSession = (exercises: SessionWithExercises["exercises"]): SessionWithExercises => ({
  id: "session-1",
  owner_id: "user-1",
  planned_at: "2026-10-04T10:00:00.000Z",
  status: "planned",
  visibility: "private",
  exercises,
});

describe("session estimation", () => {
  it("uses explicit duration and counts configured rest exactly once", () => {
    const session = baseSession([
      {
        id: "se-1",
        session_id: "session-1",
        exercise_id: "ex-1",
        order_index: 1,
        planned: { extras: { rest_after_exercise_sec: 30 } },
        sets: [
          { id: "s1", order_index: 1, duration_sec: 40, rest_sec: 20 },
          { id: "s2", order_index: 2, duration_sec: 50, rest_sec: 999 },
        ],
      },
      {
        id: "se-2",
        session_id: "session-1",
        exercise_id: "ex-2",
        order_index: 2,
        planned: null,
        sets: [{ id: "s3", order_index: 1, duration_sec: 60, rest_sec: 999 }],
      },
    ]);

    const estimate = estimateSessionComposition(session);

    expect(estimate.activeDurationSec).toBe(150);
    expect(estimate.restDurationSec).toBe(50);
    expect(estimate.minimumTotalDurationSec).toBe(200);
    expect(estimate.complete).toBe(true);
  });

  it("returns an explicit incomplete result for repetitions, which have no time of their own", () => {
    const session = baseSession([
      {
        id: "se-1",
        session_id: "session-1",
        exercise_id: "ex-1",
        order_index: 1,
        planned: { sets: 2, reps: 8 },
        sets: [],
      },
    ]);

    const estimate = estimateSessionComposition(session);

    expect(estimate.activeDurationSec).toBeNull();
    expect(estimate.minimumTotalDurationSec).toBeNull();
    expect(estimate.complete).toBe(false);
    expect(estimate.missingInputs).toContain("exercise:ex-1:duration");
  });
});
