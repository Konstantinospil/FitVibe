import { it, expect, beforeAll, beforeEach } from "@jest/globals";
import { randomUUID } from "node:crypto";
import request from "supertest";
import {
  down,
  up,
} from "../../../apps/backend/src/db/migrations/202612270002_create_session_share_links.js";
import app from "../../../apps/backend/src/app.js";
import { SHARE_TOKEN_HEADER } from "../../../apps/backend/src/modules/share-links/share-links.schemas.js";
import db from "../../../apps/backend/src/db/index.js";
import { executeAccountDeletion } from "../../../apps/backend/src/modules/users/dsr.service.js";
import { collectUserData } from "../../../apps/backend/src/modules/users/users.export.service.js";
import { latestAdultBirthDate } from "../../../apps/backend/src/modules/users/users.age-policy.js";
import {
  ensureRolesSeeded,
  ensureUsernameColumnExists,
  truncateAll,
} from "../../setup/test-helpers.js";
import { describeWithTestDatabase } from "../../setup/db-availability.js";
import { signInNewAthlete, type SignedInAthlete } from "../test-helpers/athlete-session.js";

const LINKS = "/api/v1/share-links";
const HOUR_MS = 3_600_000;

/** Links to single workouts (ADR-071, ADR-010, #808 A5). */
describeWithTestDatabase("Integration: share links", () => {
  let owner: SignedInAthlete;
  let reader: SignedInAthlete;
  let sessionId: string;

  const create = (id = sessionId, bearer = owner.bearer) =>
    request(app).post(LINKS).set("Authorization", bearer).send({ session_id: id });
  const open = (token: string, bearer = reader.bearer) =>
    request(app).get(`${LINKS}/open`).set("Authorization", bearer).set(SHARE_TOKEN_HEADER, token);
  const list = async (bearer = owner.bearer) =>
    (await request(app).get(LINKS).set("Authorization", bearer).expect(200)).body as {
      data: Array<{ id: string; token: string; session: { id: string } }>;
      total: number;
    };
  const revoke = (id: string, bearer = owner.bearer) =>
    request(app).delete(`${LINKS}/${id}`).set("Authorization", bearer);
  const setVisibility = (visibility: string) =>
    request(app)
      .patch(`/api/v1/sessions/${sessionId}`)
      .set("Authorization", owner.bearer)
      .send({ visibility })
      .expect(200);
  const visibilityOf = async () =>
    (await db("sessions").where({ id: sessionId }).first<{ visibility: string }>("visibility"))
      .visibility;
  const aliasOf = async (athlete: SignedInAthlete) =>
    (await db("profiles").where({ user_id: athlete.userId }).first<{ alias: string }>("alias"))
      .alias;

  const expectNotFound = (response: request.Response) => {
    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe("E.SHARE_LINK.NOT_FOUND");
  };

  async function logSession(visibility: string): Promise<string> {
    const [exercise] = await db("exercises")
      .insert({ name: `Squat ${randomUUID()}`, type_code: "strength", owner_id: owner.userId })
      .returning<Array<{ id: string }>>("id");
    const response = await request(app)
      .post("/api/v1/sessions")
      .set("Authorization", owner.bearer)
      .send({
        status: "completed",
        visibility,
        title: "Leg day",
        notes: "Private note",
        planned_at: new Date(Date.now() - HOUR_MS).toISOString(),
        exercises: [
          {
            order: 1,
            exercise_id: exercise.id,
            sets: [
              {
                order: 1,
                status: "completed",
                planned: { reps: 5, weight_kg: 100 },
                reps: 3,
                weight_kg: 111.25,
              },
            ],
          },
        ],
      });
    expect(response.status).toBe(201);
    return response.body.id as string;
  }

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
    owner = await signInNewAthlete(app, "owner");
    reader = await signInNewAthlete(app, "reader");
    sessionId = await logSession("private");
  }, 60_000);

  it("opens a private workout for a signed-in athlete, without the owner's results or notes", async () => {
    const created = await create();
    expect(created.status).toBe(201);
    expect(created.body.token.length).toBeGreaterThanOrEqual(40);
    expect(await visibilityOf()).toBe("link");

    const opened = await open(created.body.token);

    expect(opened.status).toBe(200);
    expect(opened.body).toMatchObject({
      title: "Leg day",
      isOwner: false,
      owner: { username: await aliasOf(owner) },
    });
    expect(opened.body.exercises).toHaveLength(1);
    expect(opened.body.exercises[0].sets[0].planned).toMatchObject({ reps: 5, weight_kg: 100 });
    const text = JSON.stringify(opened.body);
    expect(text).not.toContain("111.25");
    expect(text).not.toContain("Private note");
    expect(text).not.toContain(sessionId);
  });

  it("answers 404 without a token", async () => {
    const response = await request(app).get(`${LINKS}/open`).set("Authorization", reader.bearer);
    expect(response.status).toBe(404);
  });

  it("answers 401 without signing in and shows nothing of the workout", async () => {
    const { token } = (await create()).body;
    const response = await request(app).get(`${LINKS}/open`).set(SHARE_TOKEN_HEADER, token);
    expect(response.status).toBe(401);
    expect(JSON.stringify(response.body)).not.toContain("Leg day");
  });

  it("returns the open link instead of a second one, also for simultaneous requests", async () => {
    const responses = await Promise.all([create(), create(), create()]);
    expect(responses.map((response) => response.status).sort()).toEqual([200, 200, 201]);
    expect(new Set(responses.map((response) => response.body.token)).size).toBe(1);
    expect((await list()).total).toBe(1);
  });

  it("ends when its owner revokes it, and a new link has a new token", async () => {
    const first = (await create()).body;
    expect((await revoke(first.id)).status).toBe(204);

    expectNotFound(await open(first.token));
    expectNotFound(await revoke(first.id));
    expect(await visibilityOf()).toBe("private");
    expect((await list()).data).toEqual([]);

    const second = (await create()).body;
    expect(second.token).not.toBe(first.token);
    expect((await open(second.token)).status).toBe(200);
    expectNotFound(await open(first.token));
  });

  it("keeps a public workout public when its link ends", async () => {
    await setVisibility("public");
    const link = (await create()).body;
    expect(await visibilityOf()).toBe("public");
    await revoke(link.id).expect(204);
    expect(await visibilityOf()).toBe("public");
  });

  it("ends when the workout is made private", async () => {
    const link = (await create()).body;
    await setVisibility("private");
    expectNotFound(await open(link.token));
    expect((await list()).total).toBe(0);
  });

  it("pauses while the workout is reopened", async () => {
    const link = (await create()).body;
    await request(app)
      .post(`/api/v1/sessions/${sessionId}/reopen`)
      .set("Authorization", owner.bearer)
      .expect(200);
    expectNotFound(await open(link.token));

    await db("sessions")
      .where({ id: sessionId })
      .update({ status: "completed", completed_at: new Date().toISOString() });
    expect((await open(link.token)).status).toBe(200);
  });

  it("answers 404 for a token that doesn't exist", async () => {
    const response = await open("not-a-token");
    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe("E.SHARE_LINK.NOT_FOUND");
  });

  it("stays closed while a block stands between the two, in either direction", async () => {
    const { token } = (await create()).body;
    const pairs: Array<[SignedInAthlete, SignedInAthlete]> = [
      [owner, reader],
      [reader, owner],
    ];
    for (const [blocker, blocked] of pairs) {
      const block = `/api/v1/feed/users/${await aliasOf(blocked)}/block`;
      await request(app).post(block).set("Authorization", blocker.bearer).expect(200);
      expectNotFound(await open(token));
      await request(app).delete(block).set("Authorization", blocker.bearer).expect(200);
      expect((await open(token)).status).toBe(200);
    }
  });

  it("is hidden while its owner isn't an active adult account", async () => {
    const { token } = (await create()).body;
    const tooYoung = new Date(`${latestAdultBirthDate()}T00:00:00.000Z`);
    tooYoung.setUTCDate(tooYoung.getUTCDate() + 1);
    for (const date_of_birth of [tooYoung.toISOString().slice(0, 10), null]) {
      await db("profiles").where({ user_id: owner.userId }).update({ date_of_birth });
      expectNotFound(await open(token));
    }
    await db("profiles")
      .where({ user_id: owner.userId })
      .update({ date_of_birth: latestAdultBirthDate() });
    expect((await open(token)).status).toBe(200);

    await db("users").where({ id: owner.userId }).update({ status: "suspended" });
    expectNotFound(await open(token));
  });

  it("only lets the owner create, list and revoke", async () => {
    expect((await create(sessionId, reader.bearer)).status).toBe(404);
    const link = (await create()).body;
    expect((await list(reader.bearer)).data).toEqual([]);
    expectNotFound(await revoke(link.id, reader.bearer));
    expect((await open(link.token)).status).toBe(200);
  });

  it("refuses a workout that isn't finished", async () => {
    const planned = await request(app)
      .post("/api/v1/sessions")
      .set("Authorization", owner.bearer)
      .send({
        title: "Later",
        planned_at: new Date(Date.now() + HOUR_MS).toISOString(),
        exercises: [],
      });
    const response = await create(planned.body.id);
    expect(response.status).toBe(422);
    expect(response.body.error.code).toBe("E.SHARE_LINK.SESSION_NOT_COMPLETED");
  });

  it("records creating, opening and revoking, without the token", async () => {
    const link = (await create()).body;
    await open(link.token).expect(200);
    await revoke(link.id).expect(204);

    const audit = await db("audit_log")
      .where({ entity_type: "session_share_links", entity_id: link.id })
      .orderBy("created_at")
      .select("action", "actor_user_id", "metadata");
    expect(audit.map(({ action, actor_user_id }) => [action, actor_user_id])).toEqual([
      ["share_link.create", owner.userId],
      ["share_link.open", reader.userId],
      ["share_link.revoke", owner.userId],
    ]);
    expect(JSON.stringify(audit)).not.toContain(link.token);
  });

  it("is part of the owner's data export", async () => {
    const link = (await create()).body;
    const data = await collectUserData(owner.userId);
    expect(data.social.shareLinks).toEqual([expect.objectContaining({ id: link.id })]);
  });

  it("is deleted with its owner's account", async () => {
    const { token } = (await create()).body;
    await db("users").where({ id: owner.userId }).update({ status: "pending_deletion" });
    await executeAccountDeletion(owner.userId);
    expect(await db("session_share_links").where({ owner_id: owner.userId })).toEqual([]);
    expectNotFound(await open(token));
  });
});

// No workout is logged here: scoring one runs on in the background, and its
// writes would lock against dropping the table.
describe("Integration: share links migration", () => {
  it("turns the link default into private and can be rolled back", async () => {
    await truncateAll();
    await ensureRolesSeeded();
    const owner = await signInNewAthlete(app, "owner");
    const trx = await db.transaction();
    try {
      await down(trx);
      expect(await trx.schema.hasTable("session_share_links")).toBe(false);
      await trx("users").where({ id: owner.userId }).update({ default_visibility: "link" });
      await up(trx);
      expect(await trx.schema.hasTable("session_share_links")).toBe(true);
      const user = await trx("users").where({ id: owner.userId }).first("default_visibility");
      expect(user.default_visibility).toBe("private");
    } finally {
      await trx.rollback();
    }
  });
});
