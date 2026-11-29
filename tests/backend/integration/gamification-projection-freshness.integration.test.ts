import { it, expect, beforeAll, beforeEach } from "@jest/globals";
import request from "supertest";
import { v4 as uuidv4 } from "uuid";
import app from "../../../apps/backend/src/app.js";
import db from "../../../apps/backend/src/db/index.js";
import { reconcileGamificationProjection } from "../../../apps/backend/src/modules/points/gamification-projection.service.js";
import {
  getGamificationProjectionState,
  markGamificationProjectionFresh,
  markGamificationProjectionStale,
} from "../../../apps/backend/src/modules/points/points.repository.js";
import {
  ensureRolesSeeded,
  ensureUsernameColumnExists,
  truncateAll,
} from "../../setup/test-helpers.js";
import { describeWithTestDatabase } from "../../setup/db-availability.js";
import { signInNewAthlete, type SignedInAthlete } from "../test-helpers/athlete-session.js";

const DAY = 24 * 60 * 60 * 1000;
const ALGORITHM_VERSION = "test-version";

/** Waits out the in-memory queue's background reconcile jobs. */
const settle = async (userId: string) => {
  for (let attempt = 0; attempt < 50; attempt += 1) {
    const state = await getGamificationProjectionState(userId);
    if (state && !state.isStale) {
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
};

/**
 * Two workouts saved close together: the first one's reconcile job must not
 * mark the projection fresh over the second one, or the second is never scored.
 */
describeWithTestDatabase("Integration: gamification projection freshness", () => {
  let athlete: SignedInAthlete;
  let squatId: string;

  const logWorkout = async (daysAgo: number) => {
    const response = await request(app)
      .post("/api/v1/sessions")
      .set("Authorization", athlete.bearer)
      .send({
        status: "completed",
        planned_at: new Date(Date.now() - daysAgo * DAY).toISOString(),
        planned_duration_min: 30,
        exercises: [
          {
            order: 1,
            exercise_id: squatId,
            sets: [{ order: 1, status: "completed", reps: 5, weight_kg: 80 }],
          },
        ],
      });
    expect(response.status).toBe(201);
    return (response.body as { id: string }).id;
  };

  beforeAll(async () => {
    await ensureUsernameColumnExists();
  });

  beforeEach(async () => {
    const { env } = await import("../../../apps/backend/src/config/env.js");
    (env as { readOnlyMode: boolean }).readOnlyMode = false;
    await truncateAll();
    await ensureRolesSeeded();
    athlete = await signInNewAthlete(app, "projection");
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

  it("stays stale when a workout marked it stale after the reconcile read the state", async () => {
    await markGamificationProjectionStale(athlete.userId, false);
    const seen = await getGamificationProjectionState(athlete.userId);
    // Another workout is saved while the reconcile is still running.
    await new Promise((resolve) => setTimeout(resolve, 5));
    await markGamificationProjectionStale(athlete.userId, false);

    await expect(
      markGamificationProjectionFresh(athlete.userId, ALGORITHM_VERSION, undefined, seen),
    ).resolves.toBe(false);
    expect((await getGamificationProjectionState(athlete.userId))?.isStale).toBe(true);
  });

  it("marks fresh when nothing changed since the reconcile read the state", async () => {
    await markGamificationProjectionStale(athlete.userId, false);
    const seen = await getGamificationProjectionState(athlete.userId);

    await expect(
      markGamificationProjectionFresh(athlete.userId, ALGORITHM_VERSION, undefined, seen),
    ).resolves.toBe(true);
    expect((await getGamificationProjectionState(athlete.userId))?.isStale).toBe(false);
  });

  it("scores every unscored workout when reconciling for one of them", async () => {
    const first = await logWorkout(3);
    const second = await logWorkout(2);
    await settle(athlete.userId);

    // Undo the second workout's scoring, as if its job never ran.
    await db("user_points").where({ user_id: athlete.userId, source_id: second }).del();
    await db("vibe_level_changes").where({ user_id: athlete.userId, session_id: second }).del();
    await db("sessions").where({ id: second }).update({ points: null });
    await markGamificationProjectionStale(athlete.userId, false);

    const result = await reconcileGamificationProjection(athlete.userId, { sessionId: first });

    expect(result.sessionsProcessed).toBe(2);
    const scored = await db("sessions").where({ id: second }).first<{ points: number | null }>();
    expect(scored?.points).not.toBeNull();
    const changes = await db("vibe_level_changes")
      .where({ user_id: athlete.userId, session_id: second, is_active: true })
      .count<{ count: string }[]>("* as count");
    expect(Number(changes[0]?.count)).toBeGreaterThan(0);
  });
});
