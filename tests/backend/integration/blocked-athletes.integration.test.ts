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

  it("ends the follows between the two, which don't come back after unblocking", async () => {
    const follow = async (follower: SignedInAthlete, followed: SignedInAthlete) =>
      request(app)
        .post(`/api/v1/feed/users/${await aliasOf(followed)}/follow`)
        .set("Authorization", follower.bearer);
    await follow(athlete, first);
    await follow(first, athlete);
    await follow(second, athlete);

    await block(athlete, first);
    const follows = () => db("followers").select("follower_id", "following_id");
    const kept = [{ follower_id: second.userId, following_id: athlete.userId }];
    expect(await follows()).toEqual(kept);
    expect((await follow(first, athlete)).status).toBe(403);

    await request(app)
      .delete(`/api/v1/feed/users/${await aliasOf(first)}/block`)
      .set("Authorization", athlete.bearer)
      .expect(200);
    expect(await follows()).toEqual(kept);
    expect((await follow(first, athlete)).status).toBe(200);
  });

  it("never leaves a follow behind when following and blocking at the same time", async () => {
    const alias = await aliasOf(athlete);
    for (let round = 0; round < 5; round += 1) {
      await Promise.all([
        request(app).post(`/api/v1/feed/users/${alias}/follow`).set("Authorization", first.bearer),
        block(athlete, first),
      ]);
      expect(await db("followers").where({ follower_id: first.userId })).toEqual([]);
      await db("user_blocks").del();
    }
  });

  it("hides the comments of the two from each other, also under a third athlete's workout", async () => {
    const completedAt = new Date().toISOString();
    const [session] = await db("sessions")
      .insert({
        owner_id: second.userId,
        title: "Shared run",
        planned_at: completedAt,
        completed_at: completedAt,
        status: "completed",
        visibility: "public",
      })
      .returning<Array<{ id: string }>>("id");
    const [item] = await db("feed_items")
      .insert({
        owner_id: second.userId,
        session_id: session.id,
        visibility: "public",
        published_at: completedAt,
      })
      .returning<Array<{ id: string }>>("id");
    const url = `/api/v1/feed/item/${item.id}/comments`;
    for (const { bearer, userId } of [athlete, first]) {
      await request(app)
        .post(url)
        .set("Authorization", bearer)
        .send({ body: `From ${userId}` })
        .expect(201);
    }
    const seenBy = async ({ bearer }: SignedInAthlete) => {
      const comments = await request(app).get(url).set("Authorization", bearer).expect(200);
      const feed = await request(app).get("/api/v1/feed").set("Authorization", bearer).expect(200);
      return {
        authors: (comments.body.comments as Array<{ author: { id: string } }>).map(
          ({ author }) => author.id,
        ),
        count: (feed.body.items as Array<{ stats: { comments: number } }>)[0].stats.comments,
      };
    };
    const both = { authors: [athlete.userId, first.userId], count: 2 };
    expect(await seenBy(athlete)).toEqual(both);

    await block(athlete, first);
    expect(await seenBy(athlete)).toEqual({ authors: [athlete.userId], count: 1 });
    expect(await seenBy(first)).toEqual({ authors: [first.userId], count: 1 });
    expect(await seenBy(second)).toEqual(both);
  });

  it("the migration ends follows that a block already hid", async () => {
    const { up } =
      await import("../../../apps/backend/src/db/migrations/202612280001_end_follows_of_blocked_athletes.js");
    await db("user_blocks").insert({ blocker_id: athlete.userId, blocked_id: first.userId });
    await db("followers").insert([
      { follower_id: athlete.userId, following_id: first.userId },
      { follower_id: first.userId, following_id: athlete.userId },
      { follower_id: athlete.userId, following_id: second.userId },
    ]);
    await up(db);
    expect(await db("followers").pluck("following_id")).toEqual([second.userId]);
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
