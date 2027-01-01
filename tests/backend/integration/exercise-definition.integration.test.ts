import { it, expect, beforeAll, beforeEach, describe } from "@jest/globals";
import request from "supertest";
import app from "../../../apps/backend/src/app.js";
import db from "../../../apps/backend/src/db/index.js";
import {
  down,
  up,
} from "../../../apps/backend/src/db/migrations/202612310001_define_exercises_by_measure.js";
import { seed as seedGlobalExercises } from "../../../apps/backend/src/db/seeds/008_global_exercises.js";
import { GLOBAL_EXERCISE_COUNT } from "../../../apps/backend/src/db/fixtures/globalExerciseCount.js";
import {
  ensureRolesSeeded,
  ensureUsernameColumnExists,
  truncateAll,
} from "../../setup/test-helpers.js";
import { describeWithTestDatabase } from "../../setup/db-availability.js";
import { signInNewAthlete, type SignedInAthlete } from "../test-helpers/athlete-session.js";

type Measure = "distance_duration" | "duration" | "repetition" | "result";

/** ADR-085: how an exercise is measured decides what a workout can hold. */
describeWithTestDatabase("Integration: what an exercise is", () => {
  let athlete: SignedInAthlete;

  const send = (method: "post" | "put" | "patch", path: string, body: object) =>
    request(app)[method](`/api/v1${path}`).set("Authorization", athlete.bearer).send(body);

  const addExercise = async (measure: Measure) => {
    const response = await send("post", "/exercises", {
      name: `Measured by ${measure}`,
      measure,
      main_vibe: "endurance",
    });
    expect(response.status).toBe(201);
    return response.body.id as string;
  };

  const planWith = (exerciseId: string, planned: object, block?: object) =>
    send("post", "/sessions", {
      title: "Measured",
      planned_at: "2027-03-01T10:00:00.000Z",
      visibility: "private",
      ...(block ? { blocks: [{ ref: 1, rounds: 1, ...block }] } : {}),
      exercises: [
        {
          exercise_id: exerciseId,
          order: 1,
          ...(block ? { block_ref: 1 } : {}),
          sets: [{ order: 1, status: "planned", planned }],
        },
      ],
    });

  beforeAll(ensureUsernameColumnExists);

  beforeEach(async () => {
    await truncateAll();
    await ensureRolesSeeded();
    athlete = await signInNewAthlete(app, "measure");
  }, 60_000);

  describe("targets and results that fit (US-2.11-AC01)", () => {
    const values = { reps: 5, weight_kg: 20, duration_sec: 60, distance_m: 400 };
    type Metric = keyof typeof values;
    const allowed: Record<Measure, Metric[]> = {
      distance_duration: ["distance_m", "duration_sec", "weight_kg"],
      duration: ["duration_sec", "weight_kg"],
      repetition: ["reps", "weight_kg"],
      result: [],
    };

    it.each(Object.keys(allowed) as Measure[])("%s", async (measure) => {
      const exerciseId = await addExercise(measure);
      for (const metric of Object.keys(values) as Metric[]) {
        const response = await planWith(exerciseId, { [metric]: values[metric] });
        const fits = allowed[measure].includes(metric);
        expect([metric, response.status]).toEqual([metric, fits ? 201 : 422]);
        if (fits) {
          expect(response.body.exercises[0].measure).toBe(measure);
          await db("sessions").where({ id: response.body.id }).del();
        } else {
          expect(response.body.error.code).toBe("E.SESSION.METRIC_NOT_ALLOWED");
        }
      }
      // Effort and rest suit every measure, and a refused workout left nothing behind.
      expect((await planWith(exerciseId, { rpe: 6, rest_sec: 30 })).status).toBe(201);
      expect(await db("sessions").where({ owner_id: athlete.userId })).toHaveLength(1);
    });

    it("lets an interval time repetitions, because the round has the time", async () => {
      const exerciseId = await addExercise("repetition");
      const interval = { kind: "interval", work_sec: 40, rest_sec: 20 };
      expect((await planWith(exerciseId, { duration_sec: 40 }, interval)).status).toBe(201);
    });

    it("refuses a value that doesn't fit during the workout", async () => {
      const exerciseId = await addExercise("result");
      const { body: session } = await planWith(exerciseId, {});
      const started = await send("patch", `/sessions/${session.id}`, {
        status: "in_progress",
        started_at: new Date().toISOString(),
      });
      expect(started.status).toBe(200);
      const set = `/sessions/${session.id}/sets/${session.exercises[0].sets[0].id}`;
      expect((await send("patch", set, { status: "completed", reps: 3 })).status).toBe(422);
      expect((await send("patch", set, { status: "completed" })).status).toBe(200);
    });
  });

  it("keeps how a used exercise is measured", async () => {
    const exerciseId = await addExercise("duration");
    expect((await send("put", `/exercises/${exerciseId}`, { measure: "result" })).status).toBe(200);
    await planWith(exerciseId, {});
    const refused = await send("put", `/exercises/${exerciseId}`, { measure: "duration" });
    expect([refused.status, refused.body.error.code]).toEqual([409, "EXERCISE_MEASURE_IN_USE"]);
  });

  it("empties the Library once, keeps finished workouts by name and seeds the new list (US-2.8-AC05)", async () => {
    const trx = await db.transaction();
    try {
      await down(trx);
      const [exercise] = await trx("exercises")
        .insert({ name: "Old squat", owner_id: athlete.userId, tags: "[]", is_public: true })
        .returning<Array<{ id: string }>>("id");
      const [session] = await trx("sessions")
        .insert({
          owner_id: athlete.userId,
          planned_at: "2026-12-01T10:00:00Z",
          completed_at: "2026-12-01T11:00:00Z",
          status: "completed",
          visibility: "private",
        })
        .returning<Array<{ id: string }>>("id");
      await trx("session_exercises").insert({
        session_id: session.id,
        exercise_id: exercise.id,
        order_index: 1,
      });
      await trx("workout_templates").insert({
        owner_id: athlete.userId,
        source_session_id: session.id,
        name: "Saved",
      });
      await trx("personal_records").insert({
        user_id: athlete.userId,
        exercise_id: exercise.id,
        metric: "weight",
        value: 100,
      });

      await up(trx);
      await seedGlobalExercises(trx);

      expect(await trx("exercises").whereNotNull("owner_id")).toEqual([]);
      expect(await trx("exercises")).toHaveLength(GLOBAL_EXERCISE_COUNT);
      expect(await trx("workout_templates")).toEqual([]);
      expect(await trx("personal_records")).toEqual([]);
      expect(await trx("session_exercises").where({ session_id: session.id })).toEqual([
        expect.objectContaining({ exercise_id: null, exercise_name: "Old squat" }),
      ]);
    } finally {
      await trx.rollback();
    }
  });
});
