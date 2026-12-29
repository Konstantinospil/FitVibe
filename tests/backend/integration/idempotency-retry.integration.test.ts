/** A request that failed can be sent again with its Idempotency-Key (ADR-007). */
import type { Knex } from "knex";
import request from "supertest";
import { v4 as uuidv4 } from "uuid";
import app from "../../../apps/backend/src/app.js";
import db from "../../../apps/backend/src/db/index.js";
import { recomputeProgress } from "../../../apps/backend/src/modules/plans/plans.service.js";
import { describeWithTestDatabase } from "../../setup/db-availability.js";
import {
  ensureRolesSeeded,
  ensureUsernameColumnExists,
  truncateAll,
} from "../../setup/test-helpers.js";
import { signInNewAthlete, type SignedInAthlete } from "../test-helpers/athlete-session.js";

const KEY = "retry-after-failure";
const TYPE = { code: "retry_type", name: "Retry", description: "Added after the first try" };

/** Resolves once a query in this database waits for a lock of another transaction. */
async function waitForBlockedQuery(): Promise<void> {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    const { rows } = await db.raw<{ rows: unknown[] }>(
      "SELECT 1 FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock'",
    );
    if (rows.length > 0) {
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  throw new Error("No query waited for the first transaction");
}

describeWithTestDatabase("Integration: retry with an idempotency key", () => {
  let athlete: SignedInAthlete;

  const create = () =>
    request(app)
      .post("/api/v1/exercises")
      .set("Authorization", athlete.bearer)
      .set("Idempotency-Key", KEY)
      .send({ name: "Retried", type_code: TYPE.code });

  beforeAll(ensureUsernameColumnExists);

  beforeEach(async () => {
    await truncateAll();
    await ensureRolesSeeded();
    await db("exercise_types").where({ code: TYPE.code }).del();
    athlete = await signInNewAthlete(app, "retry");
  }, 60_000);

  afterAll(async () => {
    await db("exercises").where({ type_code: TYPE.code }).del();
    await db("exercise_types").where({ code: TYPE.code }).del();
  });

  it("runs again after a failure, and only once after a success", async () => {
    const failed = await create();
    expect(failed.status).toBeGreaterThanOrEqual(400);
    expect(await db("idempotency_keys").where({ key: KEY })).toEqual([]);

    await db("exercise_types").insert(TYPE);
    const retried = await create();
    expect(retried.status).toBe(201);

    const replayed = await create();
    expect(replayed.headers["idempotent-replayed"]).toBe("true");
    expect(replayed.body).toEqual(retried.body);
    expect(await db("exercises").where({ owner_id: athlete.userId })).toHaveLength(1);
  });

  describe("a workout whose saving fails halfway", () => {
    const saveWorkout = (body: Record<string, unknown>, key: string = KEY) =>
      request(app)
        .post("/api/v1/sessions")
        .set("Authorization", athlete.bearer)
        .set("Idempotency-Key", key)
        .send({ title: "Morning run", planned_at: new Date(Date.now() - 7_200_000), ...body });
    const workouts = () => db("sessions").where({ owner_id: athlete.userId });

    const breakTable = (table: string) =>
      db.raw(`
        CREATE FUNCTION test_refuse_${table}() RETURNS trigger LANGUAGE plpgsql
          AS $$ BEGIN RAISE EXCEPTION 'refused by the test'; END $$;
        CREATE TRIGGER refuse_by_test BEFORE INSERT OR UPDATE ON ${table}
          FOR EACH ROW EXECUTE FUNCTION test_refuse_${table}();
      `);
    const repairTable = (table: string) =>
      db.raw(`DROP FUNCTION IF EXISTS test_refuse_${table}() CASCADE`);

    afterEach(async () => {
      await repairTable("feed_items");
      await repairTable("plans");
    });

    const createPlan = async () => {
      const response = await request(app)
        .post("/api/v1/plans")
        .set("Authorization", athlete.bearer)
        .send({ name: "Base block" });
      expect(response.status).toBe(201);
      return response.body.id as string;
    };

    it("saves nothing when publishing fails, and once on the next try", async () => {
      const body = { status: "completed", visibility: "public" };
      await breakTable("feed_items");
      expect((await saveWorkout(body)).status).toBe(500);
      expect(await workouts()).toHaveLength(0);

      await repairTable("feed_items");
      const retried = await saveWorkout(body);
      expect(retried.status).toBe(201);
      expect(await workouts()).toHaveLength(1);
      expect(await db("feed_items").where({ session_id: retried.body.id })).toHaveLength(1);
      expect(await db("audit_log").where({ action: "feed.publish" })).toHaveLength(1);
    });

    it("saves nothing when the plan's progress fails, and once on the next try", async () => {
      const planId = await createPlan();
      await breakTable("plans");
      expect((await saveWorkout({ plan_id: planId })).status).toBe(500);
      expect(await workouts()).toHaveLength(0);

      await repairTable("plans");
      expect((await saveWorkout({ plan_id: planId })).status).toBe(201);
      expect(await workouts()).toHaveLength(1);
      expect(await db("plans").where({ id: planId }).first()).toMatchObject({ session_count: 1 });
    });

    it("counts both workouts of a plan when they are saved at the same time", async () => {
      const planId = await createPlan();
      const addWorkout = (trx: Knex.Transaction) =>
        trx("sessions").insert({
          id: uuidv4(),
          owner_id: athlete.userId,
          plan_id: planId,
          planned_at: new Date(),
          status: "planned",
          visibility: "private",
        });

      const first = await db.transaction();
      await addWorkout(first);
      await recomputeProgress(athlete.userId, planId, first);
      // The second one starts while the first isn't committed, so it can't see it yet.
      const second = db.transaction(async (trx) => {
        await addWorkout(trx);
        await recomputeProgress(athlete.userId, planId, trx);
      });
      await waitForBlockedQuery();
      await first.commit();
      await second;

      expect(await db("plans").where({ id: planId }).first()).toMatchObject({ session_count: 2 });
    });
  });
});
