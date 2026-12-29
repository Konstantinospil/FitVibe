import { it, expect, beforeAll, beforeEach } from "@jest/globals";
import { randomUUID } from "node:crypto";
import type { Knex } from "knex";
import request from "supertest";
import {
  down,
  up,
} from "../../../apps/backend/src/db/migrations/202612270001_unique_exercise_names.js";
import app from "../../../apps/backend/src/app.js";
import db from "../../../apps/backend/src/db/index.js";
import {
  ensureRolesSeeded,
  ensureUsernameColumnExists,
  truncateAll,
} from "../../setup/test-helpers.js";
import { describeWithTestDatabase } from "../../setup/db-availability.js";
import { signInNewAdministrator } from "../test-helpers/admin-session.js";
import { signInNewAthlete } from "../test-helpers/athlete-session.js";

const EXERCISES = "/api/v1/exercises";
const SIMULTANEOUS = 6;

/** US-2.1-AC05: exercise names are unique per owner (#808 A1, ADR-072). */
describeWithTestDatabase("Integration: exercise name uniqueness", () => {
  let adminBearer: string;
  let athleteBearer: string;
  let athleteId: string;

  const exercise = (name: string) => ({ name, type_code: "strength" });
  const create = (name: string, bearer: string) =>
    request(app).post(EXERCISES).set("Authorization", bearer).send(exercise(name));
  const rename = (id: string, name: string, bearer: string) =>
    request(app).put(`${EXERCISES}/${id}`).set("Authorization", bearer).send({ name });
  const activeNamed = async (name: string) =>
    Number(
      (
        await db("exercises")
          .whereRaw("lower(btrim(name)) = lower(?)", [name])
          .whereNull("archived_at")
          .count<{ count: string }[]>("* as count")
      )[0].count,
    );

  beforeAll(async () => {
    await ensureUsernameColumnExists();
  });

  beforeEach(async () => {
    await truncateAll();
    await ensureRolesSeeded();
    await db("exercise_types")
      .insert({ code: "strength", name: "Strength", description: "Strength training" })
      .onConflict("code")
      .ignore();
    adminBearer = (await signInNewAdministrator(app, "catalogue")).bearer;
    const athlete = await signInNewAthlete(app, "athlete");
    athleteBearer = athlete.bearer;
    athleteId = athlete.userId;
  }, 60_000);

  const owners = [
    { owner: "an athlete", bearer: () => athleteBearer },
    { owner: "the global catalogue", bearer: () => adminBearer },
  ];

  it.each(owners)("lets one of several simultaneous creates win for $owner", async ({ bearer }) => {
    const responses = await Promise.all(
      Array.from({ length: SIMULTANEOUS }, (_, index) =>
        create(index % 2 ? "Tempo Squat" : " tempo squat ", bearer()),
      ),
    );

    const refused = responses.filter((response) => response.status !== 201);
    expect(refused).toHaveLength(SIMULTANEOUS - 1);
    for (const response of refused) {
      expect(response.status).toBe(409);
      expect(response.body.error.code).toBe("EXERCISE_DUPLICATE");
    }
    expect(await activeNamed("tempo squat")).toBe(1);
  });

  it.each(owners)("lets a create or a rename win, not both, for $owner", async ({ bearer }) => {
    const { id } = (await create("Front Squat", bearer())).body as { id: string };

    const responses = await Promise.all([
      create("Tempo Squat", bearer()),
      rename(id, "Tempo Squat", bearer()),
    ]);

    expect(responses.filter((response) => response.status === 409)).toHaveLength(1);
    expect(await activeNamed("tempo squat")).toBe(1);
  });

  it("answers 409 when only the index notices the duplicate", async () => {
    // Holds the name in an open transaction, so the check before the write can't see it.
    const trx = await db.transaction();
    await trx("exercises").insert({ ...exercise("Tempo Squat"), owner_id: athleteId });
    const pending = create("Tempo Squat", athleteBearer).then((response) => response);
    await waitForBlockedInsert();
    await trx.commit();

    const response = await pending;
    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe("EXERCISE_DUPLICATE");
  });

  it("frees the name of an archived exercise", async () => {
    const { id } = (await create("Tempo Squat", athleteBearer)).body as { id: string };
    expect((await create("Tempo Squat", athleteBearer)).status).toBe(409);

    await request(app).delete(`${EXERCISES}/${id}`).set("Authorization", athleteBearer).expect(204);

    expect((await create("Tempo Squat", athleteBearer)).status).toBe(201);
  });

  it("keeps the names of different owners apart", async () => {
    expect((await create("Tempo Squat", adminBearer)).status).toBe(201);
    expect((await create("Tempo Squat", athleteBearer)).status).toBe(201);
  });

  it("numbers duplicates from before the index, reports them and keeps recorded names", async () => {
    await inRolledBackTransaction(async (trx) => {
      await down(trx);
      const row = (name: string, minute: number, extra: object = {}) => ({
        id: randomUUID(),
        type_code: "strength",
        owner_id: athleteId,
        name,
        created_at: new Date(Date.UTC(2026, 0, 1, 0, minute)).toISOString(),
        ...extra,
      });
      const oldest = row("Squat", 0);
      const second = row("squat ", 1);
      const taken = row("Squat (2)", 2);
      const archived = row("Squat", 3, { archived_at: new Date().toISOString() });
      const globals = [row("Squat", 4, { owner_id: null }), row("SQUAT", 5, { owner_id: null })];
      const long = [row("x".repeat(255), 6), row("X".repeat(255), 7)];
      await trx("exercises").insert([oldest, second, taken, archived, ...globals, ...long]);
      const [session] = await trx("sessions")
        .insert({ owner_id: athleteId, planned_at: new Date().toISOString() })
        .returning<Array<{ id: string }>>("id");
      await trx("session_exercises").insert({
        session_id: session.id,
        exercise_id: second.id,
        exercise_name: "squat ",
        order_index: 1,
      });

      await up(trx);

      const nameOf = async (id: string) =>
        (await trx("exercises").where({ id }).first<{ name: string }>("name")).name;
      expect(await nameOf(oldest.id)).toBe("Squat");
      expect(await nameOf(second.id)).toBe("squat (3)");
      expect(await nameOf(taken.id)).toBe("Squat (2)");
      expect(await nameOf(archived.id)).toBe("Squat");
      expect(await nameOf(globals[0].id)).toBe("Squat");
      expect(await nameOf(globals[1].id)).toBe("SQUAT (2)");
      expect(await nameOf(long[1].id)).toBe(`${"X".repeat(251)} (2)`);

      const recorded = await trx("session_exercises")
        .where({ session_id: session.id })
        .first("exercise_id", "exercise_name");
      expect(recorded).toEqual({ exercise_id: second.id, exercise_name: "squat " });

      const reported = await trx("audit_log")
        .where({ action: "rename_duplicate", entity_id: second.id })
        .first("metadata");
      expect(reported.metadata).toEqual({ from: "squat ", to: "squat (3)" });

      await down(trx);
      await expect(trx("exercises").insert(row("Squat", 8)).returning("id")).resolves.toHaveLength(
        1,
      );
    });
  });

  /** PostgreSQL DDL is transactional, so the shared test database stays as it was. */
  async function inRolledBackTransaction(body: (trx: Knex.Transaction) => Promise<void>) {
    const trx = await db.transaction();
    try {
      await body(trx);
    } finally {
      await trx.rollback();
    }
  }

  async function waitForBlockedInsert() {
    const isWaiting = async () => {
      const { rows } = await db.raw<{ rows: unknown[] }>(
        `SELECT 1 FROM pg_stat_activity
         WHERE datname = current_database() AND wait_event_type = 'Lock'
           AND query ILIKE 'insert into "exercises"%'`,
      );
      return rows.length > 0;
    };
    const deadline = Date.now() + 10_000;
    while (!(await isWaiting())) {
      if (Date.now() > deadline) {
        throw new Error("The second insert never waited for the first");
      }
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
  }
});
