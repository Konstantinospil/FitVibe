import { it, expect, beforeAll, beforeEach } from "@jest/globals";
import request from "supertest";
import { v4 as uuidv4 } from "uuid";
import app from "../../../apps/backend/src/app.js";
import db from "../../../apps/backend/src/db/index.js";
import { reconcileGamificationProjection } from "../../../apps/backend/src/modules/points/gamification-projection.service.js";
import { VIBE_DOMAIN_CODES } from "../../../apps/backend/src/modules/points/vibe-level.constants.js";
import {
  ensureRolesSeeded,
  ensureUsernameColumnExists,
  truncateAll,
} from "../../setup/test-helpers.js";
import { describeWithTestDatabase } from "../../setup/db-availability.js";
import { signInNewAthlete, type SignedInAthlete } from "../test-helpers/athlete-session.js";

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
const LOG_DURATION_MIN = 45;

/** 08:00 UTC on the day `daysAgo` before today. */
const morningOf = (daysAgo: number) => {
  const now = new Date();
  return new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()) -
      daysAgo * DAY +
      8 * 60 * MINUTE,
  );
};

type BalanceBody = {
  period: number;
  sessions: number;
  vibes: Array<{
    vibe: string;
    share: number | null;
    sessions: number;
    level: number;
    level_change: number;
    form: number | null;
    last_trained_at: string | null;
  }>;
};

type VibePointsBody = {
  overall: { points: number };
  vibes: Array<{ type_code: string; points: number }>;
};

/**
 * Vibe balance against real Postgres (FR-015, MVP step 4): the distribution,
 * levels and ADR-041 form come from the completed workouts' Vibe ledger, and a
 * gamification rebuild changes none of the numbers.
 */
describeWithTestDatabase("Integration: Vibe balance (FR-015)", () => {
  let athlete: SignedInAthlete;
  let squatId: string;

  const get = (path: string) =>
    request(app).get(`/api/v1/progress${path}`).set("Authorization", athlete.bearer);

  const logStrengthWorkout = async (plannedAt: Date) => {
    const response = await request(app)
      .post("/api/v1/sessions")
      .set("Authorization", athlete.bearer)
      .send({
        status: "completed",
        planned_at: plannedAt.toISOString(),
        planned_duration_min: LOG_DURATION_MIN,
        exercises: [
          {
            order: 1,
            exercise_id: squatId,
            sets: [
              { order: 1, status: "completed", reps: 5, weight_kg: 100 },
              { order: 2, status: "completed", reps: 5, weight_kg: 100 },
            ],
          },
        ],
      });
    expect(response.status).toBe(201);
  };

  beforeAll(async () => {
    await ensureUsernameColumnExists();
  });

  beforeEach(async () => {
    const { env } = await import("../../../apps/backend/src/config/env.js");
    (env as { readOnlyMode: boolean }).readOnlyMode = false;
    await truncateAll();
    await ensureRolesSeeded();
    athlete = await signInNewAthlete(app, "balance");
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

  it("shows six neutral Vibes before any training", async () => {
    const response = await get("/vibe-balance?period=30");

    expect(response.status).toBe(200);
    const body = response.body as BalanceBody;
    expect(body.period).toBe(30);
    expect(body.sessions).toBe(0);
    expect(body.vibes.map((vibe) => vibe.vibe)).toEqual(VIBE_DOMAIN_CODES);
    for (const vibe of body.vibes) {
      expect(vibe).toMatchObject({ share: null, sessions: 0, level_change: 0, form: null });
    }
  });

  it("spreads logged training across Vibes, with levels and form, and survives a rebuild", async () => {
    await logStrengthWorkout(morningOf(6));
    await logStrengthWorkout(morningOf(3));

    const first = await get("/vibe-balance?period=30");
    expect(first.status).toBe(200);
    const body = first.body as BalanceBody;
    const strength = body.vibes.find((vibe) => vibe.vibe === "strength");
    expect(body.sessions).toBe(2);
    expect(strength?.sessions).toBe(2);
    expect(strength?.share).toBeGreaterThan(0);
    expect(strength?.form).toBeGreaterThan(0);
    expect(strength?.form).toBeLessThanOrEqual(1);
    expect(strength?.last_trained_at).not.toBeNull();
    const shares = body.vibes.reduce((sum, vibe) => sum + (vibe.share ?? 0), 0);
    expect(shares).toBeCloseTo(1, 9);
    for (const vibe of body.vibes) {
      expect(vibe.level_change).toBeCloseTo(vibe.level, 6);
    }

    const pointsBefore = (await get("/vibes?months=3")).body as VibePointsBody;
    expect(pointsBefore.overall.points).toBeGreaterThan(0);

    // A full rebuild supersedes every ledger row and writes replayed ones.
    await reconcileGamificationProjection(athlete.userId, { forceFullRebuild: true });

    const after = (await get("/vibe-balance?period=30")).body as BalanceBody;
    expect(after.sessions).toBe(body.sessions);
    for (const vibe of after.vibes) {
      const before = body.vibes.find((entry) => entry.vibe === vibe.vibe);
      expect(vibe.share).toBe(before?.share);
      expect(vibe.sessions).toBe(before?.sessions);
      // The level comes from the workouts, so a rebuild leaves it where it was.
      expect(vibe.level).toBeCloseTo(before?.level ?? 0, 2);
    }
    const pointsAfter = (await get("/vibes?months=3")).body as VibePointsBody;
    expect(pointsAfter.overall.points).toBe(pointsBefore.overall.points);
  });

  it("gives the Dashboard the same level, with lifetime points per Vibe", async () => {
    const standings = () =>
      request(app).get("/api/v1/points/vibes").set("Authorization", athlete.bearer);
    type Standings = {
      vibes: Array<{ vibe: string; level: number; points: number; last_trained_at: string | null }>;
    };

    const untrained = (await standings()).body as Standings;
    expect(untrained.vibes.map((vibe) => vibe.vibe)).toEqual(VIBE_DOMAIN_CODES);
    expect(
      untrained.vibes.every(
        (vibe) => vibe.level === 0 && vibe.points === 0 && !vibe.last_trained_at,
      ),
    ).toBe(true);

    await logStrengthWorkout(morningOf(2));
    const balance = (await get("/vibe-balance?period=30")).body as BalanceBody;
    const trained = ((await standings()).body as Standings).vibes.find(
      (vibe) => vibe.vibe === "strength",
    );
    expect(trained?.points).toBeGreaterThan(0);
    expect(trained?.level).toBeCloseTo(
      balance.vibes.find((vibe) => vibe.vibe === "strength")?.level ?? 0,
      3,
    );

    expect((await request(app).get("/api/v1/points/vibes")).status).toBe(401);
  });

  it("leaves training before the range out of the distribution", async () => {
    await logStrengthWorkout(morningOf(20));

    const body = (await get("/vibe-balance?period=7")).body as BalanceBody;

    expect(body.sessions).toBe(0);
    expect(body.vibes.every((vibe) => vibe.share === null)).toBe(true);
    // Form still reflects the earlier training.
    expect(body.vibes.find((vibe) => vibe.vibe === "strength")?.form).toBeGreaterThan(0);
  });

  it("rejects a range that mixes a period with dates", async () => {
    const response = await get("/vibe-balance?period=30&from=2026-01-01&to=2026-01-31");
    expect(response.status).toBe(400);
  });
});
