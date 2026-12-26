import { it, expect, beforeAll, beforeEach } from "@jest/globals";
import request from "supertest";
import { v4 as uuidv4 } from "uuid";
import app from "../../../apps/backend/src/app.js";
import db from "../../../apps/backend/src/db/index.js";
import { ensureSessionPublished } from "../../../apps/backend/src/modules/feed/feed.publication.service.js";
import {
  ensureRolesSeeded,
  ensureUsernameColumnExists,
  truncateAll,
} from "../../setup/test-helpers.js";
import { describeWithTestDatabase } from "../../setup/db-availability.js";
import { signInNewAthlete, type SignedInAthlete } from "../test-helpers/athlete-session.js";

type Follows = {
  followers?: Array<{ id: string; viewerFollows: boolean }>;
  following?: Array<{ id: string; viewerFollows: boolean }>;
  total: number;
};
type Bookmarks = {
  bookmarks: Array<{ feedItemId: string | null; session: { id: string; title: string } }>;
  total: number;
};

/** Followers, followed athletes (US-3.5-AC02) and bookmarks (US-3.3-AC04). */
describeWithTestDatabase("Integration: follow and bookmark lists", () => {
  let viewer: SignedInAthlete;
  let ana: SignedInAthlete;
  let ben: SignedInAthlete;

  const aliasOf = async (athlete: SignedInAthlete) =>
    (await db("profiles").where({ user_id: athlete.userId }).first<{ alias: string }>("alias"))!
      .alias;
  const get = (path: string, as = viewer) =>
    request(app).get(`/api/v1${path}`).set("Authorization", as.bearer);
  const follow = (from: SignedInAthlete, to: SignedInAthlete, at: string) =>
    db("followers").insert({ follower_id: from.userId, following_id: to.userId, created_at: at });
  const block = (from: SignedInAthlete, to: SignedInAthlete) =>
    db("user_blocks").insert({ blocker_id: from.userId, blocked_id: to.userId });

  const follows = async (owner: SignedInAthlete, list: "followers" | "following", query = "") => {
    const response = await get(`/users/${await aliasOf(owner)}/${list}${query}`);
    expect(response.status).toBe(200);
    const body = response.body as Follows;
    return { ids: (body[list] ?? []).map((user) => user.id), body };
  };

  const share = async (owner: SignedInAthlete, title: string) => {
    const id = uuidv4();
    const completedAt = new Date(Date.now() - 3_600_000).toISOString();
    await db("sessions").insert({
      id,
      owner_id: owner.userId,
      title,
      planned_at: completedAt,
      completed_at: completedAt,
      status: "completed",
      visibility: "public",
    });
    await ensureSessionPublished(owner.userId, id, "public");
    const saved = await request(app)
      .post(`/api/v1/feed/session/${id}/bookmark`)
      .set("Authorization", viewer.bearer);
    expect(saved.status).toBeLessThan(300);
    return id;
  };
  const bookmarks = async (query = "") => {
    const response = await get(`/feed/bookmarks${query}`);
    expect(response.status).toBe(200);
    return response.body as Bookmarks;
  };

  beforeAll(async () => {
    await ensureUsernameColumnExists();
  });

  beforeEach(async () => {
    const { env } = await import("../../../apps/backend/src/config/env.js");
    (env as { readOnlyMode: boolean }).readOnlyMode = false;
    await truncateAll();
    await ensureRolesSeeded();
    viewer = await signInNewAthlete(app, "list-viewer");
    ana = await signInNewAthlete(app, "list-ana");
    ben = await signInNewAthlete(app, "list-ben");
  });

  it("refuses both follow lists without sign-in, on both routes", async () => {
    const alias = await aliasOf(ana);
    for (const base of ["/users", "/feed/users"]) {
      for (const list of ["followers", "following"]) {
        const response = await request(app).get(`/api/v1${base}/${alias}/${list}`);
        expect(response.status).toBe(401);
      }
    }
  });

  it("pages both directions, newest first, and marks whom the viewer follows", async () => {
    await follow(ana, viewer, "2026-12-01T10:00:00Z");
    await follow(ben, viewer, "2026-12-02T10:00:00Z");
    await follow(viewer, ana, "2026-12-03T10:00:00Z");

    const all = await follows(viewer, "followers");
    expect(all.ids).toEqual([ben.userId, ana.userId]);
    expect(all.body.total).toBe(2);
    expect(all.body.followers?.map((user) => user.viewerFollows)).toEqual([false, true]);

    const second = await follows(viewer, "followers", "?limit=1&offset=1");
    expect(second.ids).toEqual([ana.userId]);
    expect(second.body.total).toBe(2);
    expect((await follows(viewer, "following")).ids).toEqual([ana.userId]);
  });

  it("leaves out suspended and deleted athletes and blocks, in the list and in the total", async () => {
    await follow(ana, viewer, "2026-12-01T10:00:00Z");
    await follow(ben, viewer, "2026-12-02T10:00:00Z");
    for (const status of ["suspended", "pending_deletion", "deleted"]) {
      await db("users").where({ id: ben.userId }).update({ status });
      expect(await follows(viewer, "followers")).toMatchObject({
        ids: [ana.userId],
        body: { total: 1 },
      });
    }

    await block(ana, viewer);
    expect(await follows(viewer, "followers")).toMatchObject({ ids: [], body: { total: 0 } });
    expect((await get(`/users/${await aliasOf(ana)}/followers`)).status).toBe(403);
  });

  it("lists bookmarks with their feed counts, most recently bookmarked first", async () => {
    const first = await share(ana, "Hill sprints");
    const second = await share(ben, "Long run");
    await db("session_bookmarks")
      .where({ session_id: first })
      .update({ created_at: "2026-12-01T10:00:00Z" });

    const page = await bookmarks("?limit=1");
    expect(page).toMatchObject({ total: 2, bookmarks: [{ session: { id: second } }] });
    expect((await bookmarks()).bookmarks.map((item) => item.session.id)).toEqual([second, first]);
    expect(page.bookmarks[0]).toMatchObject({
      session: { title: "Long run" },
      stats: { nods: 0, comments: 0, viewerHasBookmarked: true, viewerFollowsOwner: false },
    });
  });

  it("keeps a bookmark after its owner stops sharing, and ends it with a block (ADR-010)", async () => {
    const id = await share(ana, "Hill sprints");
    const unshared = await request(app)
      .patch(`/api/v1/sessions/${id}`)
      .set("Authorization", ana.bearer)
      .send({ visibility: "private" });
    expect(unshared.status).toBe(200);
    expect(await bookmarks()).toMatchObject({
      total: 1,
      bookmarks: [{ feedItemId: null, session: { id } }],
    });

    await block(ana, viewer);
    expect(await bookmarks()).toMatchObject({ total: 0, bookmarks: [] });
  });
});
