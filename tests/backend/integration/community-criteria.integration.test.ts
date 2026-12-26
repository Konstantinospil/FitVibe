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

/** Feed search and paging (US-3.1), comments (US-3.4) and copies (US-3.6) over HTTP. */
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

  it("copies a shared workout without the owner's notes", async () => {
    const { id } = await share("Copied");
    const response = await request(app)
      .post(`/api/v1/feed/session/${id}/clone`)
      .set("Authorization", viewer.bearer)
      .send({});
    expect(response.status).toBe(201);
    expect(response.body).toMatchObject({ source_session_id: id, notes: null });
    // The owner keeps theirs.
    expect(await db("sessions").where({ id }).first("notes")).toEqual({
      notes: "Only for me: sore knee",
    });
  });
});
