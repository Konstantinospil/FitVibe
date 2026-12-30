import { describe, it, expect, beforeAll, beforeEach } from "@jest/globals";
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

const HOUR = 3_600_000;
const hoursFromNow = (hours: number) => new Date(Date.now() + hours * HOUR).toISOString();

/**
 * ADR-042 against real Postgres: a set's prescription is separate from what was
 * performed, only completed sets score, and a past workout can be logged in one
 * request (US-5.1, #289).
 */
describeWithTestDatabase("Integration: session logging (ADR-042)", () => {
  let athlete: SignedInAthlete;
  let exerciseId: string;

  const post = (body: Record<string, unknown>) =>
    request(app).post("/api/v1/sessions").set("Authorization", athlete.bearer).send(body);
  const patch = (id: string, body: Record<string, unknown>) =>
    request(app).patch(`/api/v1/sessions/${id}`).set("Authorization", athlete.bearer).send(body);
  const awardedPoints = async (sessionId: string) => {
    await reconcileGamificationProjection(athlete.userId, { sessionId });
    const row = await db("sessions").where({ id: sessionId }).first("points");
    return Number(row.points);
  };

  beforeAll(async () => {
    await ensureUsernameColumnExists();
  });

  beforeEach(async () => {
    const { env } = await import("../../../apps/backend/src/config/env.js");
    (env as { readOnlyMode: boolean }).readOnlyMode = false;
    await truncateAll();
    await ensureRolesSeeded();
    athlete = await signInNewAthlete(app, "log");
    await db("exercise_types")
      .insert({ code: "strength", name: "Strength", description: "Strength training" })
      .onConflict("code")
      .ignore();
    exerciseId = uuidv4();
    await db("exercises").insert({
      id: exerciseId,
      name: "Back Squat",
      type_code: "strength",
      owner_id: athlete.userId,
      is_public: false,
    });
  });

  it("stores a planned workout's targets as its prescription, not as performed work", async () => {
    const response = await post({
      planned_at: hoursFromNow(24),
      exercises: [
        { order: 1, exercise_id: exerciseId, sets: [{ order: 1, reps: 5, weight_kg: 100 }] },
      ],
    });

    expect(response.status).toBe(201);
    expect(response.body.exercises[0].sets[0]).toMatchObject({
      status: "planned",
      source: "prescribed",
      planned: expect.objectContaining({ reps: 5, weight_kg: 100 }),
      reps: null,
      weight_kg: null,
    });
  });

  it("logs a past workout in one request, scoring only the completed sets", async () => {
    const plannedAt = hoursFromNow(-3);
    const response = await post({
      status: "completed",
      title: "Leg day",
      planned_at: plannedAt,
      planned_duration_min: 45,
      exercises: [
        {
          order: 1,
          exercise_id: exerciseId,
          sets: [
            {
              order: 1,
              status: "completed",
              planned: { reps: 5, weight_kg: 100 },
              reps: 5,
              weight_kg: 100,
            },
            { order: 2, status: "completed", source: "added", reps: 8, weight_kg: 80 },
            { order: 3, status: "skipped", planned: { reps: 5, weight_kg: 100 } },
          ],
        },
      ],
    });

    expect(response.status).toBe(201);
    expect(response.body).toMatchObject({
      status: "completed",
      completion_outcome: "completed",
      started_at: new Date(plannedAt).toISOString(),
      completed_at: new Date(new Date(plannedAt).getTime() + 45 * 60_000).toISOString(),
    });
    expect(response.body.exercises[0].sets.map((set: { status: string }) => set.status)).toEqual([
      "completed",
      "completed",
      "skipped",
    ]);

    // The same workout completed without recording anything scores no volume.
    const unrecorded = await post({
      planned_at: hoursFromNow(-6),
      exercises: [
        {
          order: 1,
          exercise_id: exerciseId,
          sets: [
            { order: 1, planned: { reps: 5, weight_kg: 100 } },
            { order: 2, planned: { reps: 8, weight_kg: 80 } },
          ],
        },
      ],
    });
    expect((await patch(unrecorded.body.id, { status: "completed" })).status).toBe(200);

    expect(await awardedPoints(response.body.id)).toBeGreaterThan(
      await awardedPoints(unrecorded.body.id),
    );
  });

  it("keeps two decimals of a distance and names the exercise's units (ADR-081)", async () => {
    await db("exercises").where({ id: exerciseId }).update({ distance_profile: "pool" });
    // 25 and 50 yards.
    const response = await post({
      status: "completed",
      planned_at: hoursFromNow(-3),
      planned_duration_min: 45,
      exercises: [
        {
          order: 1,
          exercise_id: exerciseId,
          planned: { distance_m: 8046.72 },
          sets: [
            {
              order: 1,
              status: "completed",
              planned: { distance_m: 22.86 },
              distance_m: 45.72,
            },
          ],
        },
      ],
    });

    expect(response.status).toBe(201);
    expect(response.body.exercises[0].distance_profile).toBe("pool");
    // The exercise's own target is in metres too, not in kilometres.
    expect(response.body.exercises[0].planned.distance_m).toBe(8046.72);
    const target = await db("planned_exercise_attributes")
      .where({ session_exercise_id: response.body.exercises[0].id })
      .first("distance_m");
    expect(Number(target.distance_m)).toBe(8046.72);
    expect(response.body.exercises[0].sets[0]).toMatchObject({
      planned: expect.objectContaining({ distance_m: 22.86 }),
      distance_m: 45.72,
    });
  });

  it("stores an optional heart rate on completed sets only (issue 89)", async () => {
    const response = await post({
      status: "completed",
      planned_at: hoursFromNow(-2),
      exercises: [
        {
          order: 1,
          exercise_id: exerciseId,
          sets: [
            { order: 1, status: "completed", reps: 5, heart_rate_bpm: 148 },
            { order: 2, status: "completed", reps: 5 },
          ],
        },
      ],
    });
    expect(response.status).toBe(201);
    expect(response.body.exercises[0].sets).toEqual([
      expect.objectContaining({ heart_rate_bpm: 148 }),
      expect.objectContaining({ heart_rate_bpm: null }),
    ]);

    const outOfRange = await post({
      status: "completed",
      planned_at: hoursFromNow(-1),
      exercises: [
        {
          order: 1,
          exercise_id: exerciseId,
          sets: [{ order: 1, status: "completed", heart_rate_bpm: 300 }],
        },
      ],
    });
    expect(outOfRange.status).toBe(400);

    // The database refuses a heart rate on a set that is not completed, whatever the caller.
    const [secondSet] = response.body.exercises[0].sets.slice(1);
    await expect(
      db("exercise_sets")
        .where({ id: secondSet.id })
        .update({ status: "skipped", heart_rate_bpm: 120 }),
    ).rejects.toThrow(/exercise_sets_heart_rate_bpm_completed/);
  });

  it("refuses a log that starts in the future", async () => {
    const response = await post({ status: "completed", planned_at: hoursFromNow(1) });

    expect(response.status).toBe(422);
    expect(response.body.error.code).toBe("E.SESSION.LOG_IN_FUTURE");
  });

  it("records a stopped-early outcome only when completing, and clears it on reopen", async () => {
    const session = await post({ planned_at: hoursFromNow(-2) });

    const early = await patch(session.body.id, { completion_outcome: "stopped_early" });
    expect(early.status).toBe(400);
    expect(early.body.error.code).toBe("E.SESSION.OUTCOME_WITHOUT_COMPLETION");

    const completed = await patch(session.body.id, {
      status: "completed",
      completion_outcome: "stopped_early",
    });
    expect(completed.status).toBe(200);
    expect(completed.body.completion_outcome).toBe("stopped_early");

    const reopened = await request(app)
      .post(`/api/v1/sessions/${session.body.id}/reopen`)
      .set("Authorization", athlete.bearer);
    expect(reopened.status).toBe(200);
    expect(reopened.body.completion_outcome).toBeNull();
  });

  it("rejects contradictory sets", async () => {
    for (const set of [
      { order: 1, status: "planned", planned: { reps: 5 }, reps: 5 },
      { order: 1, status: "skipped", reps: 5 },
    ]) {
      const response = await post({
        planned_at: hoursFromNow(24),
        exercises: [{ order: 1, exercise_id: exerciseId, sets: [set] }],
      });
      expect(response.status).toBe(422);
      expect(response.body.error.code).toBe("E.SESSION.INVALID_SET");
    }
  });

  it("keeps nothing of a save that fails halfway (#289)", async () => {
    const good = { order: 1, exercise_id: exerciseId, sets: [{ order: 1, reps: 5 }] };
    // Passes every check of the request, but the database refuses the unknown exercise.
    const exercises = [good, { order: 2, exercise_id: uuidv4() }];

    const log = await post({ status: "completed", planned_at: hoursFromNow(-2), exercises });
    expect(log.status).toBeGreaterThanOrEqual(400);
    expect(await db("sessions").where({ owner_id: athlete.userId })).toEqual([]);

    const planned = await post({ planned_at: hoursFromNow(-2), exercises: [good] });
    const stored = () => db("sessions").where({ id: planned.body.id }).first();
    const before = await stored();
    const finish = await patch(planned.body.id, { status: "completed", exercises });
    expect(finish.status).toBeGreaterThanOrEqual(400);
    expect(await stored()).toEqual(before);
    expect(before).toMatchObject({ status: "planned", started_at: null, completed_at: null });
    expect(
      await db("session_exercises").where({ session_id: planned.body.id }).pluck("exercise_id"),
    ).toEqual([exerciseId]);
  });

  it("reuses a logged workout as a prescription", async () => {
    const logged = await post({
      status: "completed",
      planned_at: hoursFromNow(-3),
      exercises: [
        {
          order: 1,
          exercise_id: exerciseId,
          sets: [
            { order: 1, status: "completed", reps: 6, weight_kg: 90 },
            { order: 2, status: "skipped" },
          ],
        },
      ],
    });

    const reused = await request(app)
      .post(`/api/v1/sessions/${logged.body.id}/clone`)
      .set("Authorization", athlete.bearer)
      .send({ planned_at: hoursFromNow(48) });

    expect(reused.status).toBe(201);
    expect(reused.body.exercises[0].sets).toEqual([
      expect.objectContaining({
        order_index: 1,
        status: "planned",
        planned: expect.objectContaining({ reps: 6, weight_kg: 90 }),
        reps: null,
      }),
    ]);
  });

  it("saves a completed session within 500 ms (US-5.1-AC01)", async () => {
    const SAVE_BUDGET_MS = 500;
    const sets = Array.from({ length: 5 }, (_, index) => ({ order: index + 1, reps: 5 }));
    const durations: number[] = [];
    // The first save warms up the connection and isn't counted.
    for (let run = 0; run < 6; run += 1) {
      const planned = await post({
        planned_at: hoursFromNow(-48 - run * 2),
        exercises: [{ order: 1, exercise_id: exerciseId, sets }],
      });
      const [exercise] = planned.body.exercises;
      const started = performance.now();
      const saved = await patch(planned.body.id, {
        status: "completed",
        exercises: [
          {
            order: 1,
            exercise_id: exerciseId,
            sets: exercise.sets.map((set: { planned: object }, index: number) => ({
              order: index + 1,
              status: "completed",
              planned: set.planned,
              reps: 5,
              weight_kg: 100,
              duration_sec: 40,
              distance_m: 10,
              heart_rate_bpm: 140,
            })),
          },
        ],
      });
      durations.push(performance.now() - started);
      expect(saved.status).toBe(200);
    }
    const [, ...measured] = durations;
    expect(Math.max(...measured)).toBeLessThanOrEqual(SAVE_BUDGET_MS);
  });

  it("records who edited a session, when, and which fields changed (US-5.1-AC02)", async () => {
    const before = Date.now();
    const planned = await post({
      planned_at: hoursFromNow(-2),
      exercises: [{ order: 1, exercise_id: exerciseId, sets: [{ order: 1, reps: 5 }] }],
    });
    const { id } = planned.body;
    const setId = planned.body.exercises[0].sets[0].id;
    const lastEntry = async (action: string) => {
      const entry = await db("audit_log")
        .where({ entity_type: "sessions", entity_id: id, action })
        .orderBy("created_at", "desc")
        .first();
      expect(entry.actor_user_id).toBe(athlete.userId);
      expect(new Date(entry.created_at).getTime()).toBeGreaterThanOrEqual(before - 1000);
      expect(new Date(entry.created_at).getTime()).toBeLessThanOrEqual(Date.now() + 1000);
      return entry.metadata;
    };

    await patch(id, { title: "Evening legs", notes: "Slow" });
    expect(await lastEntry("update")).toMatchObject({
      changes: { title: "Evening legs", notes: "Slow" },
    });
    await patch(id, { status: "in_progress" });
    expect(await lastEntry("update")).toMatchObject({ changes: { status: "in_progress" } });

    // The live workout's commands.
    const command = (method: "post" | "patch", path: string, body: object = {}) => {
      const url = `/api/v1/sessions/${id}${path}`;
      const sent = method === "post" ? request(app).post(url) : request(app).patch(url);
      return sent.set("Authorization", athlete.bearer).send(body);
    };
    expect(
      (await command("patch", `/sets/${setId}`, { status: "completed", reps: 4 })).status,
    ).toBe(200);
    expect(await lastEntry("record_set")).toMatchObject({
      set_id: setId,
      status: "completed",
      changes: { status: "completed", reps: 4 },
    });
    await command("post", "/pause");
    await lastEntry("pause");
  });
});
