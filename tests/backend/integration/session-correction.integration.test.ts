import { it, expect, beforeAll, beforeEach } from "@jest/globals";
import request from "supertest";
import { v4 as uuidv4 } from "uuid";
import app from "../../../apps/backend/src/app.js";
import db from "../../../apps/backend/src/db/index.js";
import { reconcileGamificationProjection } from "../../../apps/backend/src/modules/points/gamification-projection.service.js";
import {
  ensureRolesSeeded,
  ensureUsernameColumnExists,
  truncateAll,
} from "../../setup/test-helpers.js";
import { describeWithTestDatabase } from "../../setup/db-availability.js";
import { signInNewAthlete, type SignedInAthlete } from "../test-helpers/athlete-session.js";

const MINUTE = 60_000;
const minutesAgo = (minutes: number) => new Date(Date.now() - minutes * MINUTE).toISOString();

type StoredSet = { id: string; status: string; reps: number | null; weight_kg: number | null };
type StoredExercise = {
  id: string;
  exercise_name: string;
  source: string;
  status: string;
  sets: StoredSet[];
};

/** ADR-073 against real Postgres: a finished workout is corrected in one step. */
describeWithTestDatabase("Integration: correcting a finished workout (US-5.7)", () => {
  let athlete: SignedInAthlete;
  let squat: string;
  let press: string;

  const post = (path: string, body: object = {}, who = athlete) =>
    request(app).post(`/api/v1/sessions${path}`).set("Authorization", who.bearer).send(body);
  const correct = (id: string, body: object, who = athlete) => post(`/${id}/correct`, body, who);
  const stored = (id: string) => db("sessions").where({ id }).first();

  const target = { reps: 5, weight_kg: 100 };
  /** Two planned sets, of which one was done, and one the athlete added. */
  const finished = async (over: object = {}, sets?: object[]) => {
    const response = await post("", {
      status: "completed",
      planned_at: minutesAgo(180),
      planned_duration_min: 45,
      visibility: "public",
      exercises: [
        {
          order: 1,
          exercise_id: squat,
          sets: sets ?? [
            { order: 1, status: "completed", planned: target, ...target },
            { order: 2, status: "skipped", planned: target },
            { order: 3, status: "completed", source: "added", reps: 8, weight_kg: 80 },
          ],
        },
      ],
      ...over,
    });
    expect(response.status).toBe(201);
    return response.body as { id: string; exercises: StoredExercise[] };
  };

  beforeAll(async () => {
    await ensureUsernameColumnExists();
  });

  beforeEach(async () => {
    await truncateAll();
    await ensureRolesSeeded();
    athlete = await signInNewAthlete(app, "correct");
    await db("exercise_types")
      .insert({ code: "strength", name: "Strength", description: "Strength training" })
      .onConflict("code")
      .ignore();
    [squat, press] = [uuidv4(), uuidv4()];
    await db("exercises").insert(
      [
        { id: squat, name: "Back Squat" },
        { id: press, name: "Bench Press" },
      ].map((row) => ({
        ...row,
        type_code: "strength",
        owner_id: athlete.userId,
        is_public: false,
      })),
    );
  }, 60_000);

  it("changes, adds and removes sets and exercises, and keeps everything else", async () => {
    const workout = await finished();
    const [exercise] = workout.exercises;
    const [done, skipped, extra] = exercise.sets;
    const before = await stored(workout.id);
    const feedItem = () => db("feed_items").where({ session_id: workout.id }).first();
    const shared = await feedItem();

    const response = await correct(workout.id, {
      sets: [
        { id: done.id, status: "completed", reps: 4, weight_kg: 102.5, heart_rate_bpm: 150 },
        { id: skipped.id, status: "completed", reps: 5, weight_kg: 100 },
      ],
      removed_set_ids: [extra.id],
      added_sets: [{ exercise_row_id: exercise.id, reps: 10, weight_kg: 60 }],
      added_exercises: [{ exercise_id: press, sets: [{ reps: 6, weight_kg: 70 }] }],
    });

    expect(response.status).toBe(200);
    expect(response.body.status).toBe("completed");
    const [corrected, added] = response.body.exercises as StoredExercise[];
    expect(corrected.sets).toMatchObject([
      { id: done.id, status: "completed", reps: 4, weight_kg: 102.5, planned: target },
      { id: skipped.id, status: "completed", reps: 5, weight_kg: 100, planned: target },
      { status: "completed", source: "added", reps: 10, weight_kg: 60 },
    ]);
    expect(added).toMatchObject({
      exercise_name: "Bench Press",
      source: "added",
      sets: [{ status: "completed", reps: 6, weight_kg: 70 }],
    });

    const after = await stored(workout.id);
    expect(after.started_at).toEqual(before.started_at);
    expect(after.completed_at).toEqual(before.completed_at);
    expect(after.completion_outcome).toBe(before.completion_outcome);
    // Still shared, with the same feed item, so nods and comments stay.
    expect(shared.deleted_at).toBeNull();
    expect(await feedItem()).toEqual(shared);
  });

  it("recalculates the points from the corrected workout, once", async () => {
    const workout = await finished();
    const points = async () => {
      await reconcileGamificationProjection(athlete.userId, { forceFullRebuild: true });
      const total = await db("user_points").where({ user_id: athlete.userId }).sum("points as sum");
      return { session: Number((await stored(workout.id)).points), total: Number(total[0].sum) };
    };
    const first = await points();
    const [done, , extra] = workout.exercises[0].sets;

    const response = await correct(workout.id, {
      sets: [{ id: done.id, status: "skipped" }],
      removed_set_ids: [extra.id],
    });
    expect(response.status).toBe(200);
    const second = await points();
    expect(second.session).toBeLessThan(first.session);
    expect(second.total - second.session).toBe(first.total - first.session);
  });

  it("moves a logged workout to its corrected day, also in the calendar", async () => {
    const workout = await finished();
    const startedAt = minutesAgo(3 * 24 * 60);
    const response = await correct(workout.id, {
      performed: { started_at: startedAt, duration_min: 30 },
    });
    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({
      planned_at: startedAt,
      planned_duration_min: 30,
      started_at: startedAt,
      completed_at: new Date(new Date(startedAt).getTime() + 30 * MINUTE).toISOString(),
    });
  });

  it("keeps the plan and the pauses of a workout that was planned", async () => {
    const workout = await finished();
    const plannedAt = minutesAgo(600);
    await db("sessions")
      .where({ id: workout.id })
      .update({ planned_at: plannedAt, paused_seconds: 120 });
    const startedAt = minutesAgo(300);
    const response = await correct(workout.id, {
      performed: { started_at: startedAt, duration_min: 30 },
    });
    expect(response.body).toMatchObject({
      planned_at: plannedAt,
      started_at: startedAt,
      completed_at: new Date(new Date(startedAt).getTime() + 32 * MINUTE).toISOString(),
    });
  });

  it("refuses removing planned work, but lets it be marked as skipped", async () => {
    const workout = await finished();
    const [exercise] = workout.exercises;
    const [done] = exercise.sets;
    for (const body of [
      { removed_set_ids: [done.id] },
      { removed_exercise_row_ids: [exercise.id] },
    ]) {
      const response = await correct(workout.id, body);
      expect(response.status).toBe(422);
      expect(response.body.error.code).toBe("E.SESSION.PLANNED_WORK");
    }

    const skipped = await correct(workout.id, { sets: [{ id: done.id, status: "skipped" }] });
    expect(skipped.body.exercises[0].sets[0]).toMatchObject({
      status: "skipped",
      reps: null,
      weight_kg: null,
      planned: target,
    });
  });

  it("removes an exercise that was logged without a target", async () => {
    const workout = await finished({}, [{ order: 1, status: "completed", reps: 5 }]);
    const response = await correct(workout.id, {
      removed_exercise_row_ids: [workout.exercises[0].id],
      added_exercises: [{ exercise_id: press, sets: [{ reps: 5 }] }],
    });
    expect(response.status).toBe(200);
    expect(
      (response.body.exercises as StoredExercise[]).map((exercise) => exercise.exercise_name),
    ).toEqual(["Bench Press"]);
  });

  it("changes nothing when one part of a correction is wrong", async () => {
    const workout = await finished();
    const [exercise] = workout.exercises;
    const other = await finished({ planned_at: minutesAgo(400) });
    const before = await stored(workout.id);
    const good = { id: exercise.sets[0].id, status: "completed", reps: 1 };

    for (const [body, status, code] of [
      [
        { added_exercises: [{ exercise_id: uuidv4(), sets: [{ reps: 1 }] }] },
        404,
        "E.EXERCISE.NOT_FOUND",
      ],
      [{ removed_set_ids: [other.exercises[0].sets[2].id] }, 404, "E.SESSION.SET_NOT_FOUND"],
      [
        { added_sets: [{ exercise_row_id: other.exercises[0].id, reps: 1 }] },
        404,
        "E.SESSION.EXERCISE_NOT_FOUND",
      ],
      [
        { performed: { started_at: minutesAgo(-10), duration_min: 30 } },
        422,
        "E.SESSION.LOG_IN_FUTURE",
      ],
    ] as const) {
      const response = await correct(workout.id, { sets: [good], ...body });
      expect(response.status).toBe(status);
      expect(response.body.error.code).toBe(code);
    }
    expect(
      (await correct(workout.id, { sets: [{ ...good, status: "skipped" }] })).body.error.code,
    ).toBe("E.SESSION.INVALID_SET");
    expect((await correct(workout.id, {})).status).toBe(400);

    expect((await stored(workout.id)).started_at).toEqual(before.started_at);
    expect(await db("session_exercises").where({ session_id: workout.id })).toHaveLength(1);
    expect(await db("audit_log").where({ entity_id: workout.id, action: "correct" })).toEqual([]);
    expect(await db("exercise_sets").where({ id: good.id }).first("reps")).toEqual({ reps: 5 });
  });

  it("is only for the owner, and only for a completed workout", async () => {
    const workout = await finished();
    const body = { performed: { started_at: minutesAgo(300), duration_min: 30 } };
    const stranger = await signInNewAthlete(app, "stranger");
    expect((await correct(workout.id, body, stranger)).status).toBe(404);
    expect((await request(app).post(`/api/v1/sessions/${workout.id}/correct`)).status).toBe(401);

    const planned = await post("", { planned_at: minutesAgo(-600) });
    const refused = await correct(planned.body.id, body);
    expect(refused.status).toBe(409);
    expect(refused.body.error.code).toBe("E.SESSION.NOT_COMPLETED");
  });

  it("adds a set once when the same request is sent twice", async () => {
    const workout = await finished();
    const body = { added_sets: [{ exercise_row_id: workout.exercises[0].id, reps: 3 }] };
    const key = uuidv4();
    const first = await correct(workout.id, body).set("Idempotency-Key", key);
    const second = await correct(workout.id, body).set("Idempotency-Key", key);
    expect([first.status, second.status]).toEqual([200, 200]);
    expect(second.body.exercises[0].sets).toHaveLength(4);
  });

  it("records who corrected what, with the earlier times", async () => {
    const workout = await finished();
    const before = await stored(workout.id);
    const change = { sets: [{ id: workout.exercises[0].sets[0].id, status: "skipped" }] };
    await correct(workout.id, change);
    const entry = await db("audit_log").where({ entity_id: workout.id, action: "correct" }).first();
    expect(entry.actor_user_id).toBe(athlete.userId);
    expect(entry.metadata).toMatchObject({
      changes: change,
      previous_completed_at: new Date(before.completed_at).toISOString(),
    });
  });
});
