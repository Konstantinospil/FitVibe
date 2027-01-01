import { it, expect, beforeAll, beforeEach } from "@jest/globals";
import request from "supertest";
import {
  down,
  up,
} from "../../../apps/backend/src/db/migrations/202612240001_repair_exercise_tags.js";
import app from "../../../apps/backend/src/app.js";
import db from "../../../apps/backend/src/db/index.js";
import {
  ensureRolesSeeded,
  ensureUsernameColumnExists,
  truncateAll,
} from "../../setup/test-helpers.js";
import { describeWithTestDatabase } from "../../setup/db-availability.js";
import {
  signInNewAdministrator,
  type SignedInAdministrator,
} from "../test-helpers/admin-session.js";
import { signInNewAthlete, type SignedInAthlete } from "../test-helpers/athlete-session.js";

const EXERCISES = "/api/v1/exercises";

const SQUAT = {
  name: "Tempo Squat",
  type_code: "strength",
  muscle_group: "legs",
  equipment: "barbell",
  tags: ["squat", "tempo"],
  description_en: "Four seconds down.",
  met_value: 5.5,
  seconds_per_rep: 6,
  distance_profile: "short",
};

/** Global exercises: admin management (US-2.4-AC01) and access control (US-2.4-AC02). */
describeWithTestDatabase("Integration: global exercises", () => {
  let admin: SignedInAdministrator;
  let athlete: SignedInAthlete;

  const create = (body: object, bearer = admin.bearer) =>
    request(app).post(EXERCISES).set("Authorization", bearer).send(body);
  const update = (id: string, body: object, bearer = admin.bearer) =>
    request(app).put(`${EXERCISES}/${id}`).set("Authorization", bearer).send(body);
  const archive = (id: string, bearer = admin.bearer) =>
    request(app).delete(`${EXERCISES}/${id}`).set("Authorization", bearer);
  const read = (id: string, bearer = athlete.bearer) =>
    request(app).get(`${EXERCISES}/${id}`).set("Authorization", bearer);
  const list = async (query: Record<string, string>, bearer = admin.bearer) => {
    const response = await request(app).get(EXERCISES).query(query).set("Authorization", bearer);
    expect(response.status).toBe(200);
    return (response.body.data as Array<{ name: string }>).map((exercise) => exercise.name);
  };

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
    admin = await signInNewAdministrator(app, "catalogue");
    athlete = await signInNewAthlete(app, "athlete");
  }, 60_000);

  it("creates an exercise every athlete can use, with the values as entered", async () => {
    const created = await create(SQUAT);

    expect(created.status).toBe(201);
    expect(created.body).toMatchObject({ ...SQUAT, owner_id: null, is_public: true });
    const seen = await read(created.body.id);
    expect(seen.status).toBe(200);
    expect(seen.body).toMatchObject(SQUAT);
    expect(await list({ q: "tempo" }, athlete.bearer)).toEqual([SQUAT.name]);
  });

  it("edits and archives, and records every change", async () => {
    const { id } = (await create(SQUAT)).body as { id: string };

    const edited = await update(id, { name: "Paused Squat", tags: [], description_en: null });
    expect(edited.status).toBe(200);
    expect(edited.body).toMatchObject({ name: "Paused Squat", tags: [], description_en: null });

    expect((await archive(id)).status).toBe(204);
    expect((await read(id)).status).toBe(404);
    expect(await list({ owner_id: "global" })).toEqual([]);
    expect(await list({ owner_id: "global", include_archived: "true" })).toEqual(["Paused Squat"]);

    const audit = await db("audit_log")
      .where({ entity_type: "exercises", entity_id: id })
      .orderBy("created_at")
      .select("action", "actor_user_id");
    expect(audit).toEqual(
      ["create", "update", "archive"].map((action) => ({ action, actor_user_id: admin.userId })),
    );
  });

  it("offers athletes their own, global and public exercises, but no archived or private ones (#289)", async () => {
    const other = await signInNewAthlete(app, "other");
    const own = (name: string) => ({ ...SQUAT, name });
    await create(own("Global"));
    await create(own("Mine"), athlete.bearer);
    await create({ ...own("Shared"), is_public: true }, other.bearer);
    await create(own("Private to another"), other.bearer);
    const archived = await create(own("Archived"), athlete.bearer);
    expect((await archive(archived.body.id, athlete.bearer)).status).toBe(204);

    expect((await list({}, athlete.bearer)).sort()).toEqual(["Global", "Mine", "Shared"]);
    expect(await list({ q: "shar" }, athlete.bearer)).toEqual(["Shared"]);
  });

  it("lists only global exercises for the catalogue filter", async () => {
    await create(SQUAT);
    expect((await create({ ...SQUAT, name: "My squat" }, athlete.bearer)).status).toBe(201);

    expect(await list({ owner_id: "global" })).toEqual([SQUAT.name]);
  });

  it("rejects a second global exercise with the same name", async () => {
    await create(SQUAT);

    expect((await create({ ...SQUAT, name: "tempo squat" })).status).toBe(409);
  });

  it("answers 403 when an athlete tries to create, edit or archive one", async () => {
    const { id } = (await create(SQUAT)).body as { id: string };

    expect((await create({ ...SQUAT, owner_id: null }, athlete.bearer)).status).toBe(403);
    expect((await update(id, { name: "Mine" }, athlete.bearer)).status).toBe(403);
    expect((await archive(id, athlete.bearer)).status).toBe(403);
    expect((await read(id)).body.name).toBe(SQUAT.name);
  });

  it("gives a superadmin the same rights as an admin", async () => {
    const superadmin = await signInNewAdministrator(app, "super", "superadmin");
    const created = await create(SQUAT, superadmin.bearer);

    expect(created.body).toMatchObject({ owner_id: null });
    expect((await archive(created.body.id, superadmin.bearer)).status).toBe(204);
  }, 60_000);

  it("repairs exercises whose empty tag list was stored as an object", async () => {
    const { id } = (await create({ ...SQUAT, tags: [] })).body as { id: string };
    const trx = await db.transaction();
    try {
      await down(trx);
      await trx("exercises").where({ id }).update({ tags: "{}" });
      await up(trx);
      expect(await trx("exercises").where({ id }).first("tags")).toEqual({ tags: [] });
    } finally {
      await trx.rollback();
    }
  });
});
