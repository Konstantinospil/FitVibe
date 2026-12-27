import { it, expect, beforeAll, beforeEach } from "@jest/globals";
import request from "supertest";
import app from "../../../apps/backend/src/app.js";
import db from "../../../apps/backend/src/db/index.js";
import {
  ensureRolesSeeded,
  ensureUsernameColumnExists,
  truncateAll,
} from "../../setup/test-helpers.js";
import { describeWithTestDatabase } from "../../setup/db-availability.js";
import { signInNewAthlete, type SignedInAthlete } from "../test-helpers/athlete-session.js";

const BLOCKS = "/api/v1/feed/blocks";

/** The athlete's own list of blocked athletes (#808 A7). */
describeWithTestDatabase("Integration: blocked athletes", () => {
  let athlete: SignedInAthlete;
  let first: SignedInAthlete;
  let second: SignedInAthlete;

  const aliasOf = async ({ userId }: SignedInAthlete) =>
    (await db("profiles").where({ user_id: userId }).first<{ alias: string }>("alias")).alias;
  const block = async (blocker: SignedInAthlete, blocked: SignedInAthlete) =>
    request(app)
      .post(`/api/v1/feed/users/${await aliasOf(blocked)}/block`)
      .set("Authorization", blocker.bearer)
      .expect(200);
  const list = async ({ bearer }: SignedInAthlete, query = {}) =>
    (await request(app).get(BLOCKS).query(query).set("Authorization", bearer).expect(200)).body as {
      blocked: Array<{ id: string; username: string }>;
      total: number;
    };

  beforeAll(async () => {
    await ensureUsernameColumnExists();
  });

  beforeEach(async () => {
    await truncateAll();
    await ensureRolesSeeded();
    athlete = await signInNewAthlete(app, "athlete");
    first = await signInNewAthlete(app, "first");
    second = await signInNewAthlete(app, "second");
  }, 60_000);

  it("lists whom the athlete blocked, newest first, one page at a time", async () => {
    await block(athlete, first);
    await block(athlete, second);

    const all = await list(athlete);
    expect(all.total).toBe(2);
    expect(all.blocked.map((entry) => entry.id)).toEqual([second.userId, first.userId]);
    expect(all.blocked[0].username).toBe(await aliasOf(second));

    const page = await list(athlete, { limit: 1, offset: 1 });
    expect(page).toMatchObject({ total: 2, limit: 1, offset: 1 });
    expect(page.blocked.map((entry) => entry.id)).toEqual([first.userId]);
  });

  it("shows nobody else the list, not even the blocked athlete", async () => {
    await block(athlete, first);

    expect((await list(first)).blocked).toEqual([]);
    expect((await list(second)).blocked).toEqual([]);
    expect((await request(app).get(BLOCKS)).status).toBe(401);
  });

  it("keeps a suspended athlete in the list, so they can be unblocked", async () => {
    await block(athlete, first);
    await db("users").where({ id: first.userId }).update({ status: "suspended" });
    expect((await list(athlete)).total).toBe(1);

    await request(app)
      .delete(`/api/v1/feed/users/${await aliasOf(first)}/block`)
      .set("Authorization", athlete.bearer)
      .expect(200);
    expect((await list(athlete)).total).toBe(0);
  });
});
