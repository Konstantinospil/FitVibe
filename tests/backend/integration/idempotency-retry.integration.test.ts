/** A request that failed can be sent again with its Idempotency-Key (ADR-007). */
import request from "supertest";
import app from "../../../apps/backend/src/app.js";
import db from "../../../apps/backend/src/db/index.js";
import { describeWithTestDatabase } from "../../setup/db-availability.js";
import {
  ensureRolesSeeded,
  ensureUsernameColumnExists,
  truncateAll,
} from "../../setup/test-helpers.js";
import { signInNewAthlete, type SignedInAthlete } from "../test-helpers/athlete-session.js";

const KEY = "retry-after-failure";
const TYPE = { code: "retry_type", name: "Retry", description: "Added after the first try" };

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
});
