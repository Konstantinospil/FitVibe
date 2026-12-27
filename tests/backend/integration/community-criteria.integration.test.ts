import { it, expect, beforeAll, beforeEach } from "@jest/globals";
import request from "supertest";
import { v4 as uuidv4 } from "uuid";
import app from "../../../apps/backend/src/app.js";
import db from "../../../apps/backend/src/db/index.js";
import { ensureSessionPublished } from "../../../apps/backend/src/modules/feed/feed.publication.service.js";
import { FEED_COMMENT_MAX_LENGTH } from "../../../apps/backend/src/modules/feed/feed.schemas.js";
import {
  ensureRolesSeeded,
  ensureUsernameColumnExists,
  truncateAll,
} from "../../setup/test-helpers.js";
import { describeWithTestDatabase } from "../../setup/db-availability.js";
import { signInNewAthlete, type SignedInAthlete } from "../test-helpers/athlete-session.js";

type Feed = { items: Array<{ feedItemId: string; session: { id: string } }>; total: number };
type Comments = { comments: Array<{ id: string; body: string; author: { id: string } }> };

const HOUR_MS = 3_600_000;

/** Feed search and order (US-3.1), sharing (US-3.2), comments (US-3.4) and copies (US-3.6). */
describeWithTestDatabase("Integration: community criteria", () => {
  let owner: SignedInAthlete;
  let viewer: SignedInAthlete;
  let stranger: SignedInAthlete;

  const share = async (
    title: string,
    { exercises = [], hoursAgo = 1 }: { exercises?: string[]; hoursAgo?: number } = {},
  ) => {
    const id = uuidv4();
    const at = new Date(Date.now() - hoursAgo * HOUR_MS).toISOString();
    await db("sessions").insert({
      id,
      owner_id: owner.userId,
      title,
      notes: "Only for me: sore knee",
      planned_at: at,
      completed_at: at,
      status: "completed",
      visibility: "public",
    });
    for (const [index, name] of exercises.entries()) {
      await db("session_exercises").insert({
        id: uuidv4(),
        session_id: id,
        order_index: index + 1,
        exercise_name: name,
      });
    }
    const { feedItemId } = await ensureSessionPublished(owner.userId, id, "public");
    await db("feed_items").where({ id: feedItemId }).update({ published_at: at });
    return { id, feedItemId };
  };

  const feed = async (query: string) => {
    const response = await request(app)
      .get(`/api/v1/feed?scope=public${query}`)
      .set("Authorization", viewer.bearer);
    expect(response.status).toBe(200);
    const body = response.body as Feed;
    return { ids: body.items.map((item) => item.session.id), total: body.total };
  };

  const commentsPath = (feedItemId: string) => `/api/v1/feed/item/${feedItemId}/comments`;
  const comment = (as: SignedInAthlete, feedItemId: string, body: string, key?: string) => {
    const post = request(app).post(commentsPath(feedItemId)).set("Authorization", as.bearer);
    return (key ? post.set("Idempotency-Key", key) : post).send({ body });
  };
  const comments = async (feedItemId: string, query = "") => {
    const response = await request(app)
      .get(`${commentsPath(feedItemId)}${query}`)
      .set("Authorization", viewer.bearer);
    expect(response.status).toBe(200);
    return (response.body as Comments).comments;
  };
  const removeComment = (as: SignedInAthlete, id: string) =>
    request(app).delete(`/api/v1/feed/comments/${id}`).set("Authorization", as.bearer);

  beforeAll(async () => {
    await ensureUsernameColumnExists();
  });

  beforeEach(async () => {
    const { env } = await import("../../../apps/backend/src/config/env.js");
    (env as { readOnlyMode: boolean }).readOnlyMode = false;
    await truncateAll();
    await ensureRolesSeeded();
    owner = await signInNewAthlete(app, "community-owner");
    viewer = await signInNewAthlete(app, "community-viewer");
    stranger = await signInNewAthlete(app, "community-stranger");
  });

  it("finds a workout once by title, exercise or athlete, and pages without repeats", async () => {
    const newer = await share("Leg day", {
      exercises: ["Front squat", "Back squat", "Lunge"],
      hoursAgo: 1,
    });
    const older = await share("Leg day two", { exercises: ["Goblet squat"], hoursAgo: 2 });
    await share("Easy run", { exercises: ["Running"], hoursAgo: 3 });

    for (const sort of ["", "&sort=date", "&sort=popularity", "&sort=relevance"]) {
      expect(await feed(`&q=leg${sort}`)).toEqual({ ids: [newer.id, older.id], total: 2 });
      expect(await feed(`&q=SQUAT${sort}`)).toEqual({ ids: [newer.id, older.id], total: 2 });
    }
    expect((await feed("&q=squat&limit=1&offset=1")).ids).toEqual([older.id]);
    expect((await feed("&q=community-owner")).total).toBe(3);
    expect(await feed("&q=nothing-like-this")).toEqual({ ids: [], total: 0 });
  });

  it("ranks by relevance: title, then exercise, then athlete, the closest match first", async () => {
    // The best match is the oldest, so sorting by date would turn the order round.
    await db("users").where({ id: owner.userId }).update({ display_name: "Squat Fan" });
    const athleteOnly = await share("Easy run", { exercises: ["Running"], hoursAgo: 1 });
    const exerciseInside = await share("Legs", {
      exercises: ["Running", "Front squat"],
      hoursAgo: 2,
    });
    const exerciseStart = await share("Legs", { exercises: ["Squat jump"], hoursAgo: 3 });
    const exerciseExact = await share("Legs", {
      exercises: ["Front squat", "Squat"],
      hoursAgo: 4,
    });
    const titleInside = await share("Heavy squat day", { hoursAgo: 5 });
    const titleStart = await share("Squat day", { exercises: ["Squat"], hoursAgo: 6 });
    const titleExact = await share("SQUAT", { hoursAgo: 7 });
    const byRelevance = [
      titleExact,
      titleStart,
      titleInside,
      exerciseExact,
      exerciseStart,
      exerciseInside,
      athleteOnly,
    ].map(({ id }) => id);

    expect(await feed("&q=squat&sort=relevance")).toEqual({ ids: byRelevance, total: 7 });
    expect((await feed("&q=squat&sort=date")).ids).toEqual([...byRelevance].reverse());
    const pages = [0, 3, 6].map((offset) =>
      feed(`&q=squat&sort=relevance&limit=3&offset=${offset}`),
    );
    expect((await Promise.all(pages)).flatMap(({ ids }) => ids)).toEqual(byRelevance);
  });

  it("puts the newest first among equal matches, and without a search text", async () => {
    const older = await share("Tempo run", { hoursAgo: 2 });
    const newer = await share("Tempo ride", { hoursAgo: 1 });
    expect((await feed("&q=tempo&sort=relevance")).ids).toEqual([newer.id, older.id]);
    for (const blank of ["", "&q=", "&q=%20%20"]) {
      expect((await feed(`${blank}&sort=relevance`)).ids).toEqual([newer.id, older.id]);
    }
  });

  it("counts nods once per athlete when a popular workout is searched by exercise", async () => {
    const busy = await share("Many squats", {
      exercises: ["Front squat", "Back squat", "Split squat"],
      hoursAgo: 2,
    });
    const liked = await share("One squat", { exercises: ["Squat"], hoursAgo: 3 });
    const nod = (as: SignedInAthlete, feedItemId: string) =>
      request(app).post(`/api/v1/feed/item/${feedItemId}/nod`).set("Authorization", as.bearer);
    await nod(viewer, busy.feedItemId);
    await nod(viewer, liked.feedItemId);
    await nod(stranger, liked.feedItemId);

    // Two nods beat one, however many exercises match.
    expect((await feed("&q=squat&sort=popularity")).ids).toEqual([liked.id, busy.id]);
  });

  it("stores a repeated comment request once and enforces the length", async () => {
    const { feedItemId } = await share("Commented");
    const key = uuidv4();
    const first = await comment(viewer, feedItemId, "Strong work", key);
    const again = await comment(viewer, feedItemId, "Strong work", key);
    expect(first.status).toBe(201);
    expect((again.body as { id: string }).id).toBe((first.body as { id: string }).id);
    expect(await comments(feedItemId)).toHaveLength(1);

    const longest = "a".repeat(FEED_COMMENT_MAX_LENGTH);
    expect((await comment(viewer, feedItemId, longest)).status).toBe(201);
    expect((await comment(viewer, feedItemId, `${longest}a`)).status).toBe(422);
    expect((await comment(viewer, feedItemId, "   ")).status).toBe(400);
  });

  it("lets only the author and the workout's owner remove a comment, and keeps the row", async () => {
    const { feedItemId } = await share("Moderated");
    const own = (await comment(viewer, feedItemId, "Mine")).body as { id: string };
    const other = (await comment(viewer, feedItemId, "Unwanted")).body as { id: string };

    expect((await removeComment(stranger, own.id)).status).toBe(403);
    expect((await removeComment(viewer, own.id)).status).toBeLessThan(300);
    expect((await removeComment(owner, other.id)).status).toBeLessThan(300);

    expect(await comments(feedItemId)).toEqual([]);
    const rows = await db("feed_comments").where({ feed_item_id: feedItemId });
    expect(rows).toHaveLength(2);
    expect(rows.every((row: { deleted_at: Date | null }) => row.deleted_at !== null)).toBe(true);
  });

  it("keeps a workout private until it is shared, and takes it back at once", async () => {
    const planned = new Date(Date.now() - HOUR_MS).toISOString();
    const created = await request(app)
      .post("/api/v1/sessions")
      .set("Authorization", owner.bearer)
      .send({ title: "Hill repeats", planned_at: planned, status: "completed" });
    expect(created.status).toBe(201);
    expect(created.body).toMatchObject({ visibility: "private" });
    const id = (created.body as { id: string }).id;
    const setVisibility = async (visibility: string) => {
      const response = await request(app)
        .patch(`/api/v1/sessions/${id}`)
        .set("Authorization", owner.bearer)
        .send({ visibility });
      expect(response.status).toBe(200);
      expect(response.body).toMatchObject({ visibility });
    };
    const copy = () =>
      request(app).post(`/api/v1/feed/session/${id}/clone`).set("Authorization", viewer.bearer);
    const hidden = { ids: [], total: 0 };

    expect(await feed("")).toEqual(hidden);
    expect(await feed("&q=hill")).toEqual(hidden);
    expect((await copy().send({})).status).toBe(403);

    await setVisibility("public");
    expect(await feed("&q=hill")).toEqual({ ids: [id], total: 1 });
    const { id: feedItemId } = await db("feed_items").where({ session_id: id }).first("id");
    expect((await comment(viewer, feedItemId, "Nice")).status).toBe(201);

    await setVisibility("private");
    expect(await feed("")).toEqual(hidden);
    expect(await feed("&q=hill")).toEqual(hidden);
    expect((await copy().send({})).status).toBe(403);
    const thread = await request(app)
      .get(commentsPath(feedItemId))
      .set("Authorization", viewer.bearer);
    expect(thread.status).toBeGreaterThanOrEqual(400);
  });

  it("lets a copy's title, date, exercises and sets change without touching the original", async () => {
    const created = await request(app)
      .post("/api/v1/sessions")
      .set("Authorization", owner.bearer)
      .send({
        title: "Original",
        planned_at: new Date(Date.now() - HOUR_MS).toISOString(),
        exercises: [
          { exercise_id: null, order: 1, sets: [{ order: 1, reps: 10, weight_kg: 100 }] },
        ],
      });
    expect(created.status).toBe(201);
    const id = (created.body as { id: string }).id;
    await db("sessions")
      .where({ id })
      .update({ status: "completed", visibility: "public", completed_at: new Date() });
    await ensureSessionPublished(owner.userId, id, "public");
    const original = async () => {
      const response = await request(app)
        .get(`/api/v1/sessions/${id}`)
        .set("Authorization", owner.bearer);
      expect(response.status).toBe(200);
      return response.body as unknown;
    };
    const before = await original();

    const copied = await request(app)
      .post(`/api/v1/feed/session/${id}/clone`)
      .set("Authorization", viewer.bearer)
      .send({});
    expect(copied.status).toBe(201);
    const changed = await request(app)
      .patch(`/api/v1/sessions/${(copied.body as { id: string }).id}`)
      .set("Authorization", viewer.bearer)
      .send({
        title: "Mine",
        planned_at: new Date(Date.now() + HOUR_MS).toISOString(),
        exercises: [
          { exercise_id: null, order: 1, sets: [{ order: 1, reps: 5, weight_kg: 60 }] },
          { exercise_id: null, order: 2, sets: [{ order: 1, reps: 8, weight_kg: 20 }] },
        ],
      });
    expect(changed.status).toBe(200);
    expect(changed.body).toMatchObject({ title: "Mine" });
    expect((changed.body as { exercises: unknown[] }).exercises).toHaveLength(2);
    expect(await original()).toEqual(before);
  });

  it("bookmarks and unbookmarks once however often it is asked, until the workout is deleted", async () => {
    const { id } = await share("Saved");
    const bookmark = (method: "post" | "delete") => {
      const path = `/api/v1/feed/session/${id}/bookmark`;
      const call = method === "post" ? request(app).post(path) : request(app).delete(path);
      return call.set("Authorization", viewer.bearer);
    };
    const total = async () => {
      const response = await request(app)
        .get("/api/v1/feed/bookmarks")
        .set("Authorization", viewer.bearer);
      expect(response.status).toBe(200);
      return (response.body as { total: number }).total;
    };
    for (const [method, expected] of [
      ["post", 1],
      ["post", 1],
      ["delete", 0],
      ["delete", 0],
      ["post", 1],
    ] as const) {
      expect((await bookmark(method)).status).toBeLessThan(300);
      expect(await total()).toBe(expected);
    }

    await db("sessions").where({ id }).update({ deleted_at: new Date() });
    expect(await total()).toBe(0);
  });

  it("stores a repeated report of a workout or a comment once", async () => {
    const { feedItemId } = await share("Reported");
    const { id: commentId } = (await comment(viewer, feedItemId, "Buy this")).body as {
      id: string;
    };
    for (const path of [`item/${feedItemId}`, `comments/${commentId}`]) {
      const key = uuidv4();
      for (let attempt = 0; attempt < 2; attempt += 1) {
        const response = await request(app)
          .post(`/api/v1/feed/${path}/report`)
          .set("Authorization", stranger.bearer)
          .set("Idempotency-Key", key)
          .send({ reason: "spam", details: "Advertising" });
        expect(response.status).toBe(201);
      }
    }
    const reports = await db("feed_reports")
      .where({ feed_item_id: feedItemId })
      .select<Array<{ comment_id: string | null; reason: string; details: string }>>(
        "comment_id",
        "reason",
        "details",
      );
    expect(reports).toHaveLength(2);
    expect(reports).toEqual(
      expect.arrayContaining([
        { comment_id: null, reason: "spam", details: "Advertising" },
        { comment_id: commentId, reason: "spam", details: "Advertising" },
      ]),
    );
  });

  it("copies a shared workout, without the owner's notes, through the feed only", async () => {
    const { id } = await share("Copied");
    const direct = await request(app)
      .post(`/api/v1/sessions/${id}/clone`)
      .set("Authorization", viewer.bearer)
      .send({});
    expect(direct.status).toBe(404);
    const response = await request(app)
      .post(`/api/v1/feed/session/${id}/clone`)
      .set("Authorization", viewer.bearer)
      .send({});
    expect(response.status).toBe(201);
    expect(response.body).toMatchObject({
      owner_id: viewer.userId,
      status: "planned",
      source_session_id: id,
      notes: null,
    });
    // The owner keeps theirs.
    expect(await db("sessions").where({ id }).first("notes")).toEqual({
      notes: "Only for me: sore knee",
    });
  });
});
