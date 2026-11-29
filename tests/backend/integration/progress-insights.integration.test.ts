import { it, expect, beforeAll, beforeEach } from "@jest/globals";
import request from "supertest";
import { v4 as uuidv4 } from "uuid";
import app from "../../../apps/backend/src/app.js";
import db from "../../../apps/backend/src/db/index.js";
import {
  ensureRolesSeeded,
  ensureUsernameColumnExists,
  truncateAll,
} from "../../setup/test-helpers.js";
import { describeWithTestDatabase } from "../../setup/db-availability.js";
import { signInNewAthlete, type SignedInAthlete } from "../test-helpers/athlete-session.js";

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
const LOG_DURATION_MIN = 30;

const startOfTodayUtc = () => {
  const now = new Date();
  return Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
};

/** 08:00 UTC on the day `daysAgo` before today. */
const morningOf = (daysAgo: number) =>
  new Date(startOfTodayUtc() - daysAgo * DAY + 8 * 60 * MINUTE);

type RecordBody = {
  exercise_id: string | null;
  exercise_name: string | null;
  heaviest: { weight_kg: number; reps: number | null; achieved_at: string } | null;
  most_reps: { reps: number; weight_kg: number | null; achieved_at: string } | null;
};

/**
 * The Insights data against real Postgres (FR-007, MVP step 3): personal records
 * and totals count only completed sets of completed workouts (ADR-042), the
 * streak stays current until a whole day passes without a workout, and the
 * totals change as soon as a workout is saved.
 */
describeWithTestDatabase("Integration: progress for Insights (FR-007)", () => {
  let athlete: SignedInAthlete;
  let squatId: string;

  const get = (path: string) =>
    request(app).get(`/api/v1/progress${path}`).set("Authorization", athlete.bearer);

  const logWorkout = async (plannedAt: Date, sets: Array<Record<string, unknown>>, extra = {}) => {
    const response = await request(app)
      .post("/api/v1/sessions")
      .set("Authorization", athlete.bearer)
      .send({
        status: "completed",
        planned_at: plannedAt.toISOString(),
        planned_duration_min: LOG_DURATION_MIN,
        exercises: [{ order: 1, exercise_id: squatId, sets }],
        ...extra,
      });
    expect(response.status).toBe(201);
    return response.body as { id: string; completed_at: string };
  };

  beforeAll(async () => {
    await ensureUsernameColumnExists();
  });

  beforeEach(async () => {
    const { env } = await import("../../../apps/backend/src/config/env.js");
    (env as { readOnlyMode: boolean }).readOnlyMode = false;
    await truncateAll();
    await ensureRolesSeeded();
    athlete = await signInNewAthlete(app, "insights");
    await db("exercise_types")
      .insert({ code: "strength", name: "Strength", description: "Strength training" })
      .onConflict("code")
      .ignore();
    squatId = uuidv4();
    await db("exercises").insert({
      id: squatId,
      name: "Back Squat",
      type_code: "strength",
      owner_id: athlete.userId,
      is_public: false,
    });
  });

  it("lists personal records from completed sets only, dated by the first workout that reached them", async () => {
    const twoDaysAgo = await logWorkout(morningOf(2), [
      { order: 1, status: "completed", reps: 5, weight_kg: 70 },
      // Skipped work never counts, whatever its target was.
      { order: 2, status: "skipped", planned: { reps: 20, weight_kg: 200 } },
    ]);
    const yesterday = await logWorkout(morningOf(1), [
      { order: 1, status: "completed", reps: 8, weight_kg: 50 },
      // The same load again later doesn't move the record's date.
      { order: 2, status: "completed", reps: 5, weight_kg: 70 },
    ]);
    // A planned workout's targets are a prescription, not performed work.
    const planned = await request(app)
      .post("/api/v1/sessions")
      .set("Authorization", athlete.bearer)
      .send({
        planned_at: new Date(startOfTodayUtc() + 2 * DAY).toISOString(),
        exercises: [
          {
            order: 1,
            exercise_id: squatId,
            sets: [{ order: 1, planned: { reps: 30, weight_kg: 300 } }],
          },
        ],
      });
    expect(planned.status).toBe(201);

    const response = await get("/records");
    expect(response.status).toBe(200);
    const records = response.body.data as RecordBody[];
    expect(records).toEqual([
      {
        exercise_id: squatId,
        exercise_name: "Back Squat",
        heaviest: { weight_kg: 70, reps: 5, achieved_at: twoDaysAgo.completed_at },
        most_reps: { reps: 8, weight_kg: 50, achieved_at: yesterday.completed_at },
      },
    ]);
  });

  it("keeps a streak current through today and updates the totals as soon as a workout is saved", async () => {
    await logWorkout(morningOf(3), [{ order: 1, status: "completed", reps: 5, weight_kg: 60 }]);
    // Day 2 is missed: the streak counts from day 1.
    await logWorkout(morningOf(1), [{ order: 1, status: "completed", reps: 5, weight_kg: 60 }]);

    const before = await get("/summary?period=7");
    expect(before.status).toBe(200);
    expect(before.body).toMatchObject({
      period: 7,
      sessions_completed: 2,
      total_reps: 10,
      total_volume: 600,
      current_streak_days: 1,
    });

    // A workout today extends the streak, and the very next read shows it.
    const now = Date.now();
    const todayStart = Math.max(startOfTodayUtc(), now - (LOG_DURATION_MIN + 10) * MINUTE);
    await logWorkout(new Date(todayStart), [
      { order: 1, status: "completed", reps: 3, weight_kg: 80 },
    ]);

    const after = await get("/summary?period=7");
    expect(after.body).toMatchObject({
      sessions_completed: 3,
      total_reps: 13,
      total_volume: 840,
      current_streak_days: 2,
    });

    const trends = await get("/trends?period=7&group_by=day");
    expect(trends.status).toBe(200);
    expect(
      (trends.body.data as Array<{ sessions: number }>).reduce((sum, p) => sum + p.sessions, 0),
    ).toBe(3);
  });

  it("covers a custom range by month, and leaves private workouts out of exports unless asked", async () => {
    const isoDay = (daysAgo: number) =>
      new Date(startOfTodayUtc() - daysAgo * DAY).toISOString().slice(0, 10);
    // Workouts are private unless shared; one of these is shared.
    await logWorkout(morningOf(40), [{ order: 1, status: "completed", reps: 5, weight_kg: 100 }]);
    await logWorkout(morningOf(10), [{ order: 1, status: "completed", reps: 4, weight_kg: 50 }], {
      visibility: "public",
    });

    const range = `from=${isoDay(60)}&to=${isoDay(0)}`;
    const summary = await get(`/summary?${range}`);
    expect(summary.status).toBe(200);
    expect(summary.body).toMatchObject({ period: 61, sessions_completed: 2, total_volume: 700 });

    const months = await get(`/trends?${range}&group_by=month`);
    expect(months.status).toBe(200);
    expect(
      (months.body.data as Array<{ date: string; sessions: number }>).every((point) =>
        point.date.endsWith("-01T00:00:00.000Z"),
      ),
    ).toBe(true);
    expect(
      (months.body.data as Array<{ sessions: number }>).reduce((sum, p) => sum + p.sessions, 0),
    ).toBe(2);

    const shared = await get(`/export?format=json&${range}`);
    expect(shared.body).toMatchObject({
      include_private: false,
      summary: { sessions_completed: 1 },
    });
    const everything = await get(`/export?format=json&${range}&include_private=true`);
    expect(everything.body).toMatchObject({
      include_private: true,
      summary: { sessions_completed: 2 },
    });

    const csv = await get(`/export?format=csv&${range}&include_private=true`);
    expect(csv.status).toBe(200);
    expect(csv.headers["content-type"]).toBe("text/csv; charset=utf-8");
    expect(csv.text).toContain("range,include_private,true\r\n");
    expect(csv.text.replace(/\r\n/g, "")).not.toContain("\n");

    expect((await get(`/summary?from=${isoDay(0)}&to=${isoDay(60)}`)).status).toBe(400);
  });

  it("returns no records and no streak for an athlete without completed workouts", async () => {
    const records = await get("/records");
    expect(records.body).toEqual({ data: [] });
    const summary = await get("/summary?period=30");
    expect(summary.body).toMatchObject({ sessions_completed: 0, current_streak_days: 0 });
  });
});
