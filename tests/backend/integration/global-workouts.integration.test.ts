import { it, expect, beforeAll, beforeEach } from "@jest/globals";
import request from "supertest";
import app from "../../../apps/backend/src/app.js";
import db from "../../../apps/backend/src/db/index.js";
import { loadGlobalWorkouts } from "../../../apps/backend/src/db/fixtures/globalWorkouts.js";
import {
  down,
  up,
} from "../../../apps/backend/src/db/migrations/202701010001_add_global_workouts.js";
import * as copiesMigration from "../../../apps/backend/src/db/migrations/202701010002_add_program_workout_copies.js";
import { SESSION_CALORIES_MAX } from "../../../apps/backend/src/modules/sessions/sessions.schedule.js";
import { seed as seedGlobalExercises } from "../../../apps/backend/src/db/seeds/008_global_exercises.js";
import { seed as seedGlobalWorkouts } from "../../../apps/backend/src/db/seeds/010_global_workouts.js";
import { planWorkout } from "../../../apps/backend/src/modules/workouts/workouts.service.js";
import {
  ensureRolesSeeded,
  ensureUsernameColumnExists,
  truncateAll,
} from "../../setup/test-helpers.js";
import { describeWithTestDatabase } from "../../setup/db-availability.js";
import { signInNewAthlete, type SignedInAthlete } from "../test-helpers/athlete-session.js";

const HOUR_MS = 3_600_000;
const catalogue = loadGlobalWorkouts();
const idOf = (name: string) => catalogue.find((workout) => workout.name === name)!.id;

/** Workouts without an owner, for every athlete (ADR-086, US-4.6-AC05). */
describeWithTestDatabase("Integration: global workouts", () => {
  let athlete: SignedInAthlete;

  const get = (path: string) =>
    request(app).get(`/api/v1${path}`).set("Authorization", athlete.bearer);
  const plan = (id: string, hours: number) =>
    request(app)
      .post(`/api/v1/workouts/${id}/plan`)
      .set("Authorization", athlete.bearer)
      .send({ planned_at: new Date(Date.now() + hours * HOUR_MS).toISOString() });

  beforeAll(ensureUsernameColumnExists);

  beforeEach(async () => {
    await truncateAll();
    await ensureRolesSeeded();
    await seedGlobalExercises(db);
    await seedGlobalWorkouts(db);
    athlete = await signInNewAthlete(app, "global-workouts");
  }, 60_000);

  it("lists them by name, apart from the athlete's own and other public ones", async () => {
    const { body } = await get("/workouts?scope=global&limit=50");
    expect(body.total).toBe(catalogue.length);
    const names = body.data.map(({ name }: { name: string }) => name);
    expect([...names].sort()).toEqual(catalogue.map(({ name }) => name).sort());
    expect(body.data.find(({ name }: { name: string }) => name === "Murph")).toEqual(
      expect.objectContaining({
        owner: null,
        isOwner: false,
        plannedDurationMin: 60,
        exerciseCount: 5,
        typeCodes: ["endurance", "strength"],
      }),
    );
    for (const scope of ["mine", "public"]) {
      expect((await get(`/workouts?scope=${scope}`)).body.total).toBe(0);
    }
  });

  it("shows the rounds, and what each round asks for", async () => {
    const { body } = await get(`/workouts/${idOf("Fran")}`);
    expect(body.blocks).toEqual([expect.objectContaining({ kind: "circuit", rounds: 3 })]);
    expect(body.exercises[0]).toEqual(
      expect.objectContaining({
        name: "Thruster",
        measure: "repetition",
        blockId: body.blocks[0].id,
      }),
    );
    expect(
      body.exercises[0].sets.map(({ planned }: { planned: { reps: number } }) => planned.reps),
    ).toEqual([21, 15, 9]);
  });

  it("plans every one of them as the athlete's own private session", async () => {
    for (const [index, workout] of catalogue.entries()) {
      // Ten hours apart: longer than any of them. Not over HTTP, which limits requests.
      const start = new Date(Date.now() + (1 + index * 10) * HOUR_MS).toISOString();
      const session = await planWorkout(athlete.userId, workout.id, start);
      expect(session).toEqual(
        expect.objectContaining({
          owner_id: athlete.userId,
          title: workout.name,
          notes: workout.description,
          planned_duration_min: workout.planned_duration_min,
          visibility: "private",
          status: "planned",
        }),
      );
      expect(session.exercises).toHaveLength(workout.exercises.length);
    }
    expect(await db("sessions").whereNotNull("template_id")).toHaveLength(catalogue.length);
  }, 120_000);

  it("refuses a time that is taken, and any change by an athlete", async () => {
    expect((await plan(idOf("Murph"), 5)).status).toBe(201);
    expect((await plan(idOf("Cindy"), 5)).body.error.code).toBe("E.SESSION.SCHEDULE_CONFLICT");

    const path = `/api/v1/workouts/${idOf("Murph")}`;
    const auth = (call: request.Test) => call.set("Authorization", athlete.bearer);
    expect((await auth(request(app).patch(path)).send({ name: "Mine" })).status).toBe(404);
    expect((await auth(request(app).delete(path))).status).toBe(404);
  });

  it("can be seeded again and survives a corrected text", async () => {
    await db("workout_templates")
      .where({ id: idOf("Fran") })
      .update({ description: "Old" });
    await seedGlobalWorkouts(db);
    const rows = await db("workout_templates").whereNull("owner_id");
    expect(rows).toHaveLength(catalogue.length);
    expect(rows.find(({ name }) => name === "Fran").description).not.toBe("Old");
  });

  it("is removed by a rollback and comes back with the next update", async () => {
    const trx = await db.transaction();
    try {
      await copiesMigration.down(trx);
      await down(trx);
      expect(await trx("workout_templates")).toEqual([]);
      await up(trx);
      await copiesMigration.up(trx);
      await seedGlobalWorkouts(trx);
      expect(await trx("workout_templates")).toHaveLength(catalogue.length);
    } finally {
      await trx.rollback();
    }
  });

  it("takes calories only with a finished workout", async () => {
    const { body: session } = await plan(idOf("Easy Run"), 1);
    const patch = (changes: object) =>
      request(app)
        .patch(`/api/v1/sessions/${session.id}`)
        .set("Authorization", athlete.bearer)
        .send(changes);
    const refused = await patch({ calories: 300 });
    expect([refused.status, refused.body.error.code]).toEqual([
      400,
      "E.SESSION.CALORIES_WITHOUT_RESULT",
    ]);
    await patch({ status: "in_progress" });
    const finished = await patch({ status: "completed", calories: 300 });
    expect([finished.status, finished.body.calories]).toEqual([200, 300]);

    // They can be corrected without reopening the workout, and only the owner sees them.
    const corrected = await patch({ calories: 320 });
    expect([corrected.status, corrected.body.calories]).toEqual([200, 320]);
    expect((await patch({ calories: SESSION_CALORIES_MAX + 1 })).status).toBe(400);
    await db("sessions").where({ id: session.id }).update({ visibility: "public" });
    const reader = await signInNewAthlete(app, "calories-reader");
    const read = await request(app)
      .get(`/api/v1/sessions/${session.id}`)
      .set("Authorization", reader.bearer);
    expect([read.status, read.body.calories]).toEqual([200, null]);
  });
});
