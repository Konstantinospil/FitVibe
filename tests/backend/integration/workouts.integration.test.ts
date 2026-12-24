import { describe, it, expect, beforeAll, beforeEach } from "@jest/globals";
import request from "supertest";
import { v4 as uuidv4 } from "uuid";
import app from "../../../apps/backend/src/app.js";
import db from "../../../apps/backend/src/db/index.js";
import { createUser } from "../../../apps/backend/src/modules/auth/auth.repository.js";
import { getCurrentTermsVersion } from "../../../apps/backend/src/config/terms.js";
import {
  cancelOne,
  createOne,
  getOne,
  updateOne,
} from "../../../apps/backend/src/modules/sessions/sessions.service.js";
import {
  addExercise,
  addSet,
  recordSet,
  skipExercise,
} from "../../../apps/backend/src/modules/sessions/sessions.execution.service.js";
import {
  getWorkout,
  listWorkouts,
  planWorkout,
  removeWorkout,
  renameOrShareWorkout,
  saveWorkout,
} from "../../../apps/backend/src/modules/workouts/workouts.service.js";
import {
  ensureRolesSeeded,
  ensureUsernameColumnExists,
  truncateAll,
} from "../../setup/test-helpers.js";
import { describeWithTestDatabase } from "../../setup/db-availability.js";
import {
  signInNewAthlete,
  type SignedInAthlete,
  ADULT_TEST_DATE_OF_BIRTH,
} from "../test-helpers/athlete-session.js";

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

/** An active athlete created directly, without signing in. */
async function createAthlete(prefix: string): Promise<string> {
  const id = uuidv4();
  await createUser({
    id,
    username: `${prefix}-${id.slice(0, 8)}`,
    display_name: `${prefix} athlete`,
    date_of_birth: ADULT_TEST_DATE_OF_BIRTH,
    password_hash: "not-used",
    primaryEmail: `${prefix}-${id}@example.com`,
    emailVerified: true,
    role_code: "athlete",
    status: "active",
    terms_accepted: true,
    terms_accepted_at: new Date().toISOString(),
    terms_version: getCurrentTermsVersion(),
  });
  return id;
}

function inDays(days: number, hour = 9): string {
  const at = new Date(Date.now() + days * DAY);
  at.setUTCHours(hour, 0, 0, 0);
  return at.toISOString();
}

/**
 * Reusable workouts against real Postgres (ADR-052, US-4.6): a workout is a named
 * pointer to one session's planned structure, private until its owner shares it.
 */
describeWithTestDatabase("Integration: reusable workouts (ADR-052)", () => {
  let sam: string;
  let eric: string;
  let exerciseId: string;

  /** A planned session of Sam's with one exercise and two prescribed sets. */
  async function samsSession(title = "Leg day", plannedAt = inDays(1)): Promise<string> {
    const session = await createOne(sam, {
      title,
      planned_at: plannedAt,
      planned_duration_min: 60,
      notes: "Sam's private cue",
      exercises: [
        {
          order: 1,
          exercise_id: exerciseId,
          sets: [
            { order: 1, reps: 5, weight_kg: 100 },
            { order: 2, reps: 5, weight_kg: 105 },
          ],
        },
      ],
    });
    return session.id;
  }

  beforeAll(async () => {
    await ensureUsernameColumnExists();
  });

  beforeEach(async () => {
    const { env } = await import("../../../apps/backend/src/config/env.js");
    (env as { readOnlyMode: boolean }).readOnlyMode = false;
    await truncateAll();
    await ensureRolesSeeded();
    sam = await createAthlete("sam");
    eric = await createAthlete("eric");
    await db("exercise_types")
      .insert({ code: "strength", name: "Strength", description: "Strength training" })
      .onConflict("code")
      .ignore();
    exerciseId = uuidv4();
    await db("exercises").insert({
      id: exerciseId,
      name: "Back Squat",
      type_code: "strength",
      owner_id: null,
      is_public: true,
    });
  });

  describe("saving (US-4.6-AC01)", () => {
    it("saves a session once, private, named after its title", async () => {
      const sessionId = await samsSession();

      const first = await saveWorkout(sam, { session_id: sessionId });
      expect(first.created).toBe(true);
      expect(first.workout).toMatchObject({
        name: "Leg day",
        visibility: "private",
        isOwner: true,
        plannedDurationMin: 60,
        exerciseCount: 1,
        typeCodes: ["strength"],
      });

      const again = await saveWorkout(sam, { session_id: sessionId, name: "Other name" });
      expect(again.created).toBe(false);
      expect(again.workout.id).toBe(first.workout.id);

      const session = await getOne(sam, sessionId);
      expect(session.saved_workout).toEqual({ id: first.workout.id, name: "Leg day" });
    });

    it("refuses another athlete's session, a canceled one and one without exercises", async () => {
      const sessionId = await samsSession();
      await expect(saveWorkout(eric, { session_id: sessionId })).rejects.toMatchObject({
        status: 404,
      });

      const empty = await createOne(sam, { title: "Empty", planned_at: inDays(3) });
      await expect(saveWorkout(sam, { session_id: empty.id })).rejects.toMatchObject({
        status: 422,
        code: "E.WORKOUT.NO_EXERCISES",
      });

      await cancelOne(sam, sessionId);
      await expect(saveWorkout(sam, { session_id: sessionId })).rejects.toMatchObject({
        status: 404,
        code: "E.SESSION.NOT_FOUND",
      });
    });
  });

  describe("browsing (US-4.6-AC02)", () => {
    it("lists private workouts to their owner only, and public ones to everyone", async () => {
      const { workout } = await saveWorkout(sam, { session_id: await samsSession() });

      expect((await listWorkouts(sam, "mine", 20, 0)).total).toBe(1);
      expect((await listWorkouts(eric, "public", 20, 0)).total).toBe(0);
      await expect(getWorkout(eric, workout.id)).rejects.toMatchObject({ status: 404 });

      await renameOrShareWorkout(sam, workout.id, { visibility: "public" });
      const publicList = await listWorkouts(eric, "public", 20, 0);
      expect(publicList.data).toHaveLength(1);
      expect(publicList.data[0]).toMatchObject({ id: workout.id, isOwner: false });
      expect((await listWorkouts(eric, "mine", 20, 0)).total).toBe(0);
    });

    it("hides public workouts across a block, in either direction", async () => {
      const { workout } = await saveWorkout(sam, { session_id: await samsSession() });
      await renameOrShareWorkout(sam, workout.id, { visibility: "public" });

      await db("user_blocks").insert({ blocker_id: eric, blocked_id: sam });
      expect((await listWorkouts(eric, "public", 20, 0)).total).toBe(0);
      await db("user_blocks").del();
      await db("user_blocks").insert({ blocker_id: sam, blocked_id: eric });
      await expect(getWorkout(eric, workout.id)).rejects.toMatchObject({ status: 404 });
    });

    it("shows the planned structure only, never what was done or the notes", async () => {
      const sessionId = await samsSession();
      const { workout } = await saveWorkout(sam, { session_id: sessionId });

      const detail = await getWorkout(sam, workout.id);
      expect(detail.exercises).toHaveLength(1);
      expect(detail.exercises[0]).toMatchObject({ exerciseId, typeCode: "strength" });
      expect(detail.exercises[0].sets.map((set) => set.planned?.weight_kg)).toEqual([100, 105]);
      expect(JSON.stringify(detail)).not.toContain("Sam's private cue");
    });
  });

  describe("training the session a workout was saved from (ADR-052 §3, #365)", () => {
    it("leaves the workout as it was, whatever was added or skipped", async () => {
      const sessionId = await samsSession();
      const { workout } = await saveWorkout(sam, { session_id: sessionId });
      const before = await getWorkout(sam, workout.id);

      const started = await updateOne(sam, sessionId, { status: "in_progress" });
      const row = started.exercises[0];
      await addExercise(sam, sessionId, { exercise_id: exerciseId, position: "now" });
      await addSet(sam, sessionId, row.id, { planned: { reps: 12 } });
      await recordSet(sam, sessionId, row.sets[0].id, { status: "completed", reps: 3 });
      await skipExercise(sam, sessionId, row.id);

      const after = await getWorkout(sam, workout.id);
      expect(after).toEqual(before);
      const planned = await planWorkout(sam, workout.id, inDays(3));
      expect(planned.exercises).toHaveLength(1);
      expect(planned.exercises[0].sets.map((set) => set.planned?.weight_kg)).toEqual([100, 105]);
    });

    it("includes work added before saving", async () => {
      const sessionId = await samsSession();
      await updateOne(sam, sessionId, { status: "in_progress" });
      await addExercise(sam, sessionId, { exercise_id: exerciseId, position: "end" });
      const { workout } = await saveWorkout(sam, { session_id: sessionId });
      expect((await getWorkout(sam, workout.id)).exercises).toHaveLength(2);
      expect(workout.exerciseCount).toBe(2);
    });
  });

  describe("planning (US-4.6-AC03)", () => {
    it("plans one's own workout as a new private session linked to it", async () => {
      const { workout } = await saveWorkout(sam, { session_id: await samsSession() });

      const planned = await planWorkout(sam, workout.id, inDays(7));
      expect(planned).toMatchObject({
        status: "planned",
        visibility: "private",
        title: "Leg day",
        template_id: workout.id,
        plan_id: null,
      });
      expect(planned.exercises[0].sets.map((set) => set.planned?.reps)).toEqual([5, 5]);
    });

    it("plans another athlete's public workout without their notes", async () => {
      const { workout } = await saveWorkout(sam, { session_id: await samsSession() });
      await renameOrShareWorkout(sam, workout.id, { visibility: "public", name: "Sam's legs" });

      const planned = await planWorkout(eric, workout.id, inDays(7));
      expect(planned.owner_id).toBe(eric);
      expect(planned.title).toBe("Sam's legs");
      expect(planned.notes ?? null).toBeNull();
      expect(planned.template_id).toBe(workout.id);
    });

    it("refuses another athlete's private workout and an overlapping time", async () => {
      const { workout } = await saveWorkout(sam, { session_id: await samsSession() });
      await expect(planWorkout(eric, workout.id, inDays(7))).rejects.toMatchObject({
        status: 404,
      });

      const busyAt = inDays(5);
      await samsSession("Busy", busyAt);
      await expect(planWorkout(sam, workout.id, busyAt)).rejects.toMatchObject({
        status: 422,
        code: "E.SESSION.SCHEDULE_CONFLICT",
      });
    });
  });

  describe("managing (US-4.6-AC04)", () => {
    it("lets only the owner rename, share and remove a workout", async () => {
      const { workout } = await saveWorkout(sam, { session_id: await samsSession() });
      await renameOrShareWorkout(sam, workout.id, { visibility: "public" });

      await expect(
        renameOrShareWorkout(eric, workout.id, { name: "Taken over" }),
      ).rejects.toMatchObject({ status: 404 });
      await expect(removeWorkout(eric, workout.id)).rejects.toMatchObject({ status: 404 });

      const renamed = await renameOrShareWorkout(sam, workout.id, { name: "Heavy legs" });
      expect(renamed.name).toBe("Heavy legs");

      await removeWorkout(sam, workout.id);
      expect((await listWorkouts(sam, "mine", 20, 0)).total).toBe(0);
      expect((await listWorkouts(eric, "public", 20, 0)).total).toBe(0);
    });

    it("keeps sessions planned from a workout when it is removed", async () => {
      const { workout } = await saveWorkout(sam, { session_id: await samsSession() });
      const planned = await planWorkout(sam, workout.id, inDays(7));

      await removeWorkout(sam, workout.id);
      const kept = await getOne(sam, planned.id);
      expect(kept.status).toBe("planned");
    });

    it("archives the workout when its source session is deleted or canceled", async () => {
      const deletedSession = await samsSession();
      const deleted = await saveWorkout(sam, { session_id: deletedSession });
      await cancelOne(sam, deletedSession);

      const canceledSession = await samsSession("Canceled", inDays(4));
      const canceled = await saveWorkout(sam, { session_id: canceledSession });
      await updateOne(sam, canceledSession, { status: "canceled" });

      expect((await listWorkouts(sam, "mine", 20, 0)).total).toBe(0);
      const rows = await db("workout_templates")
        .whereIn("id", [deleted.workout.id, canceled.workout.id])
        .select("archived_at");
      expect(rows).toHaveLength(2);
      expect(rows.every((row) => row.archived_at !== null)).toBe(true);
    });

    it("includes the athlete's workouts in the data export", async () => {
      const { workout } = await saveWorkout(sam, { session_id: await samsSession() });
      const { collectUserData } =
        await import("../../../apps/backend/src/modules/users/users.export.service.js");
      const exported = await collectUserData(sam);
      expect(exported.sessions.workouts.map((row) => row.id)).toEqual([workout.id]);
      expect(exported.meta.recordCounts.workouts).toBe(1);
    });
  });

  describe("HTTP routes", () => {
    let athlete: SignedInAthlete;

    beforeEach(async () => {
      athlete = await signInNewAthlete(app, "planner");
    });

    it("saves, lists, shows, plans, updates and removes over /api/v1/workouts", async () => {
      const session = await createOne(athlete.userId, {
        title: "Route workout",
        planned_at: inDays(1),
        planned_duration_min: 45,
        exercises: [{ order: 1, exercise_id: exerciseId, sets: [{ order: 1, reps: 8 }] }],
      });

      const saved = await request(app)
        .post("/api/v1/workouts")
        .set("Authorization", athlete.bearer)
        .send({ session_id: session.id });
      expect(saved.status).toBe(201);
      const savedAgain = await request(app)
        .post("/api/v1/workouts")
        .set("Authorization", athlete.bearer)
        .send({ session_id: session.id });
      expect(savedAgain.status).toBe(200);
      expect(savedAgain.body.id).toBe(saved.body.id);

      const list = await request(app)
        .get("/api/v1/workouts?scope=mine")
        .set("Authorization", athlete.bearer);
      expect(list.status).toBe(200);
      expect(list.body).toMatchObject({ total: 1, limit: 20, offset: 0 });

      const badScope = await request(app)
        .get("/api/v1/workouts?scope=everyone")
        .set("Authorization", athlete.bearer);
      expect(badScope.status).toBe(400);

      const detail = await request(app)
        .get(`/api/v1/workouts/${saved.body.id}`)
        .set("Authorization", athlete.bearer);
      expect(detail.status).toBe(200);
      expect(detail.body.exercises).toHaveLength(1);

      const planned = await request(app)
        .post(`/api/v1/workouts/${saved.body.id}/plan`)
        .set("Authorization", athlete.bearer)
        .send({ planned_at: inDays(4) });
      expect(planned.status).toBe(201);
      expect(planned.body.template_id).toBe(saved.body.id);

      const shared = await request(app)
        .patch(`/api/v1/workouts/${saved.body.id}`)
        .set("Authorization", athlete.bearer)
        .send({ visibility: "public" });
      expect(shared.status).toBe(200);
      expect(shared.body.visibility).toBe("public");

      const emptyPatch = await request(app)
        .patch(`/api/v1/workouts/${saved.body.id}`)
        .set("Authorization", athlete.bearer)
        .send({});
      expect(emptyPatch.status).toBe(400);

      const removed = await request(app)
        .delete(`/api/v1/workouts/${saved.body.id}`)
        .set("Authorization", athlete.bearer);
      expect(removed.status).toBe(204);
    });
  });

  it("requires a signed-in athlete for every workouts route", async () => {
    const id = uuidv4();
    const responses = await Promise.all([
      request(app).get("/api/v1/workouts?scope=public"),
      request(app).get(`/api/v1/workouts/${id}`),
      request(app).post("/api/v1/workouts").send({ session_id: id }),
      request(app).patch(`/api/v1/workouts/${id}`).send({ name: "Nope" }),
      request(app).delete(`/api/v1/workouts/${id}`),
      request(app)
        .post(`/api/v1/workouts/${id}/plan`)
        .send({ planned_at: inDays(2) }),
    ]);
    // 401 without a token; 403 where the CSRF check runs first on a write.
    for (const response of responses) {
      expect([401, 403]).toContain(response.status);
    }
  });
});
