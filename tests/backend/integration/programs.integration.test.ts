import { describe, it, expect, beforeAll, beforeEach } from "@jest/globals";
import request, { type Test } from "supertest";
import { v4 as uuidv4 } from "uuid";
import app from "../../../apps/backend/src/app.js";
import db from "../../../apps/backend/src/db/index.js";
import {
  cancelOne,
  createOne,
  updateOne,
} from "../../../apps/backend/src/modules/sessions/sessions.service.js";
import {
  removeWorkout,
  saveWorkout,
} from "../../../apps/backend/src/modules/workouts/workouts.service.js";
import {
  createProgram,
  editProgram,
} from "../../../apps/backend/src/modules/programs/programs.service.js";
import { collectUserData } from "../../../apps/backend/src/modules/users/users.export.service.js";
import { executeAccountDeletion } from "../../../apps/backend/src/modules/users/dsr.service.js";
import {
  ensureRolesSeeded,
  ensureUsernameColumnExists,
  truncateAll,
} from "../../setup/test-helpers.js";
import { describeWithTestDatabase } from "../../setup/db-availability.js";
import { signInNewAthlete, type SignedInAthlete } from "../test-helpers/athlete-session.js";
import { programVariant } from "../test-helpers/programs.js";

const PROGRAMS = "/api/v1/programs";
const DAY = 24 * 60 * 60 * 1000;

/** Training programs against real Postgres (ADR-081, US-4.7). */
describeWithTestDatabase("Integration: training programs (ADR-081)", () => {
  let sam: SignedInAthlete;
  let eric: SignedInAthlete;
  let sessionId: string;
  let easyRun: string;

  const as = (athlete: SignedInAthlete, call: Test) => call.set("Authorization", athlete.bearer);

  const marathon = (workoutId = easyRun) => ({
    name: "Marathon",
    description: "Sub 4 hours",
    type: "duration" as const,
    variants: [
      programVariant(workoutId, { buildUpWeeks: 11, sessionsPerWeek: 3, loadFactor: 0.8 }),
      programVariant(workoutId, { buildUpWeeks: 13, sessionsPerWeek: 4 }),
    ],
  });

  async function savedWorkout(ownerId: string, title: string, inDays: number) {
    const exerciseId = uuidv4();
    await db("exercises").insert({
      id: exerciseId,
      name: `${title} ${exerciseId}`,
      type_code: "endurance",
      owner_id: ownerId,
      is_public: false,
    });
    const session = await createOne(ownerId, {
      title,
      planned_at: new Date(Date.now() + inDays * DAY).toISOString(),
      notes: "Private cue",
      exercises: [{ order: 1, exercise_id: exerciseId, sets: [{ order: 1, distance_m: 8000 }] }],
    });
    const { workout } = await saveWorkout(ownerId, { session_id: session.id });
    return { sessionId: session.id, workoutId: workout.id };
  }

  beforeAll(async () => {
    await ensureUsernameColumnExists();
  });

  beforeEach(async () => {
    const { env } = await import("../../../apps/backend/src/config/env.js");
    (env as { readOnlyMode: boolean }).readOnlyMode = false;
    await truncateAll();
    await ensureRolesSeeded();
    await db("exercise_types")
      .insert({ code: "endurance", name: "Endurance", description: "Endurance training" })
      .onConflict("code")
      .ignore();
    sam = await signInNewAthlete(app, "sam");
    eric = await signInNewAthlete(app, "eric");
    ({ sessionId, workoutId: easyRun } = await savedWorkout(sam.userId, "Easy run", 1));
  });

  describe("creating (US-4.7-AC01)", () => {
    it("stores variants, phases, weeks and sessions that point to workouts", async () => {
      const created = await as(sam, request(app).post(PROGRAMS)).send(marathon());
      expect(created.status).toBe(201);

      const read = await as(sam, request(app).get(`${PROGRAMS}/${created.body.id}`));
      expect(read.body).toEqual(created.body);
      expect(read.body).toMatchObject({
        name: "Marathon",
        visibility: "private",
        isOwner: true,
        variants: [
          { name: "12 weeks", weekCount: 12, sessionsPerWeek: 3 },
          { name: "14 weeks", weekCount: 14, sessionsPerWeek: 4 },
        ],
        workouts: [{ id: easyRun, name: "Easy run" }],
      });
      expect(read.body.variants[0].phases).toEqual([
        { kind: "build_up", weeks: 11 },
        { kind: "tapering", weeks: 1 },
      ]);
      expect(read.body.variants[0].weeks).toHaveLength(12);
      expect(read.body.variants[0].weeks[11]).toEqual({
        week: 12,
        sessions: Array.from({ length: 3 }, () => ({ workoutId: easyRun, loadFactor: 0.8 })),
      });
    });

    it("refuses broken rules and workouts that aren't the athlete's, and saves nothing", async () => {
      const tooLong = { ...marathon(), variants: [programVariant(easyRun, { buildUpWeeks: 52 })] };
      const refusedLength = await as(sam, request(app).post(PROGRAMS)).send(tooLong);
      expect(refusedLength.status).toBe(422);
      expect(refusedLength.body.error.code).toBe("E.PROGRAM.INVALID_VARIANT");

      const refusedWorkout = await as(eric, request(app).post(PROGRAMS)).send(marathon());
      expect(refusedWorkout.status).toBe(422);
      expect(refusedWorkout.body.error.code).toBe("E.PROGRAM.WORKOUT_NOT_FOUND");

      expect(await db("programs").count("* as count").first()).toMatchObject({ count: "0" });
    });

    it("creates a program once per idempotency key", async () => {
      const send = () =>
        as(sam, request(app).post(PROGRAMS)).set("Idempotency-Key", "program-1").send(marathon());
      const first = await send();
      const second = await send();
      expect(second.body.id).toBe(first.body.id);
      expect(await db("programs").count("* as count").first()).toMatchObject({ count: "1" });
    });
  });

  describe("visibility (US-4.7-AC02)", () => {
    const publicIds = async (athlete: SignedInAthlete) => {
      const list = await as(athlete, request(app).get(`${PROGRAMS}?scope=public`));
      expect(list.status).toBe(200);
      return list.body.data.map((program: { id: string }) => program.id);
    };

    it("is private until shared, then shows the plan of private workouts only", async () => {
      const { id } = await createProgram(sam.userId, marathon());
      expect((await as(eric, request(app).get(`${PROGRAMS}/${id}`))).status).toBe(404);
      expect(await publicIds(eric)).toEqual([]);

      const shared = await as(sam, request(app).patch(`${PROGRAMS}/${id}`)).send({
        visibility: "public",
      });
      expect(shared.status).toBe(200);
      expect(await publicIds(eric)).toEqual([id]);

      const structure = await as(eric, request(app).get(`${PROGRAMS}/${id}/workouts/${easyRun}`));
      expect(structure.status).toBe(200);
      expect(structure.body.exercises[0].sets[0].planned.distance_m).toBe(8000);
      expect(JSON.stringify(structure.body)).not.toContain("Private cue");
      // The workout itself stays private.
      expect((await as(eric, request(app).get(`/api/v1/workouts/${easyRun}`))).status).toBe(404);
      const other = await as(eric, request(app).get(`${PROGRAMS}/${id}/workouts/${uuidv4()}`));
      expect(other.body.error.code).toBe("E.WORKOUT.NOT_FOUND");
    });

    it("hides programs of blocked, inactive and restricted owners", async () => {
      const { id } = await createProgram(sam.userId, marathon());
      await editProgram(sam.userId, id, { visibility: "public" });
      const hidden = async () => {
        expect(await publicIds(eric)).toEqual([]);
        expect((await as(eric, request(app).get(`${PROGRAMS}/${id}`))).status).toBe(404);
      };

      await db("user_blocks").insert({ blocker_id: sam.userId, blocked_id: eric.userId });
      await hidden();
      await db("user_blocks").del();
      expect(await publicIds(eric)).toEqual([id]);

      await db("users").where({ id: sam.userId }).update({ status: "suspended" });
      await hidden();
      await db("users").where({ id: sam.userId }).update({ status: "active" });

      await db("profiles").where({ user_id: sam.userId }).update({ date_of_birth: null });
      await hidden();
    });

    it("lets only adults share a program", async () => {
      const { id } = await createProgram(sam.userId, marathon());
      await db("profiles").where({ user_id: sam.userId }).update({ date_of_birth: null });
      const refused = await as(sam, request(app).patch(`${PROGRAMS}/${id}`)).send({
        visibility: "public",
      });
      expect(refused.status).toBe(403);
    });
  });

  describe("changing and archiving (US-4.7-AC03)", () => {
    it("lets only the owner change it, replacing the given variants", async () => {
      const { id } = await createProgram(sam.userId, marathon());
      await editProgram(sam.userId, id, { visibility: "public" });
      const refused = await as(eric, request(app).patch(`${PROGRAMS}/${id}`)).send({
        name: "Mine",
      });
      expect(refused.status).toBe(404);
      expect((await as(eric, request(app).delete(`${PROGRAMS}/${id}`))).status).toBe(404);

      const changed = await as(sam, request(app).patch(`${PROGRAMS}/${id}`)).send({
        variants: [programVariant(easyRun)],
      });
      expect(changed.body).toMatchObject({ name: "Marathon", visibility: "public" });
      expect(changed.body.variants).toHaveLength(1);

      const renamed = await as(sam, request(app).patch(`${PROGRAMS}/${id}`)).send({ name: "Half" });
      expect(renamed.body.variants).toEqual(changed.body.variants);
    });

    it("keeps workouts an active program uses, and their sessions", async () => {
      const inUse = { status: 409, code: "E.WORKOUT.IN_USE" };
      const { id } = await createProgram(sam.userId, marathon());

      await expect(removeWorkout(sam.userId, easyRun)).rejects.toMatchObject(inUse);
      await expect(cancelOne(sam.userId, sessionId)).rejects.toMatchObject(inUse);
      await expect(updateOne(sam.userId, sessionId, { status: "canceled" })).rejects.toMatchObject(
        inUse,
      );
      const session = await db("sessions").where({ id: sessionId }).first();
      expect(session).toMatchObject({ status: "planned", deleted_at: null });

      const removed = await as(sam, request(app).delete(`${PROGRAMS}/${id}`));
      expect(removed.status).toBe(204);
      expect((await as(sam, request(app).get(`${PROGRAMS}/${id}`))).status).toBe(404);
      await expect(removeWorkout(sam.userId, easyRun)).resolves.toBeUndefined();
    });

    it("never leaves an archived workout in a program saved at the same moment", async () => {
      const [created, removed] = await Promise.allSettled([
        createProgram(sam.userId, marathon()),
        removeWorkout(sam.userId, easyRun),
      ]);
      expect([created.status, removed.status].sort()).toEqual(["fulfilled", "rejected"]);
    });
  });

  it("puts programs in the data export and removes them with the account", async () => {
    await createProgram(sam.userId, marathon());
    const { programs } = (await collectUserData(sam.userId)).sessions;
    expect(programs.items).toHaveLength(1);
    expect(programs.variants).toHaveLength(2);
    expect(programs.phases).toHaveLength(4);
    expect(programs.sessions).toHaveLength(12 * 3 + 14 * 4);
    expect((await collectUserData(eric.userId)).sessions.programs.items).toEqual([]);

    await db("users").where({ id: sam.userId }).update({ status: "pending_deletion" });
    await executeAccountDeletion(sam.userId);
    for (const table of ["programs", "program_variants", "program_phases", "program_sessions"]) {
      expect(await db(table).count("* as count").first()).toMatchObject({ count: "0" });
    }
  });
});
