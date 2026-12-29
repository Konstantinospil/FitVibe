import { describe, it, expect, beforeAll, beforeEach } from "@jest/globals";
import request from "supertest";
import { v4 as uuidv4 } from "uuid";
import app from "../../../apps/backend/src/app.js";
import db from "../../../apps/backend/src/db/index.js";
import { createUser } from "../../../apps/backend/src/modules/auth/auth.repository.js";
import { getCurrentTermsVersion } from "../../../apps/backend/src/config/terms.js";
import { ensureSessionPublished } from "../../../apps/backend/src/modules/feed/feed.publication.service.js";
import {
  nodFeedItem,
  unnodFeedItem,
} from "../../../apps/backend/src/modules/feed/feed.interactions.service.js";
import {
  calendarMonthWindow,
  getBillboard,
} from "../../../apps/backend/src/modules/feed/feed.billboard.service.js";
import {
  ensureRolesSeeded,
  ensureUsernameColumnExists,
  truncateAll,
} from "../../setup/test-helpers.js";
import { describeWithTestDatabase } from "../../setup/db-availability.js";
import {
  signInNewAthlete,
  type SignedInAthlete,
  ADULT_TEST_DATE_OF_BIRTH,
} from "../test-helpers/athlete-session.js";

const HOUR = 60 * 60 * 1000;

/** An active athlete created directly, without signing in. */
async function createAthlete(prefix: string): Promise<string> {
  const id = uuidv4();
  await createUser({
    id,
    username: `${prefix}-${id.slice(0, 8)}`,
    display_name: `${prefix} athlete`,
    date_of_birth: ADULT_TEST_DATE_OF_BIRTH,
    password_hash: "not-used",
    primaryEmail: `${prefix}-${id}@example.com`,
    emailVerified: true,
    role_code: "athlete",
    status: "active",
    terms_accepted: true,
    terms_accepted_at: new Date().toISOString(),
    terms_version: getCurrentTermsVersion(),
  });
  return id;
}

/** A completed session, shared to the feed; returns its feed item id. */
async function sharePerformance(
  ownerId: string,
  title: string,
  visibility: "public" | "followers" = "public",
): Promise<{ feedItemId: string; sessionId: string }> {
  const sessionId = uuidv4();
  const completedAt = new Date(Date.now() - HOUR).toISOString();
  await db("sessions").insert({
    id: sessionId,
    owner_id: ownerId,
    title,
    planned_at: completedAt,
    completed_at: completedAt,
    status: "completed",
    visibility,
  });
  const { feedItemId } = await ensureSessionPublished(ownerId, sessionId, visibility);
  return { feedItemId, sessionId };
}

/** A nod given at a chosen time, as history would hold it. */
async function nodAt(feedItemId: string, userId: string, at: Date): Promise<void> {
  await db("feed_nods").insert({ feed_item_id: feedItemId, user_id: userId, created_at: at });
}

/**
 * Nods and the monthly Billboard against real Postgres (ADR-053, FR-011): a nod
 * rewards one shared performance and is credited to the athlete who did it.
 */
describeWithTestDatabase("Integration: nods and the monthly Billboard (ADR-053)", () => {
  let sam: string;
  let eric: string;
  let viewer: string;

  beforeAll(async () => {
    await ensureUsernameColumnExists();
  });

  beforeEach(async () => {
    const { env } = await import("../../../apps/backend/src/config/env.js");
    (env as { readOnlyMode: boolean }).readOnlyMode = false;
    await truncateAll();
    await ensureRolesSeeded();
    sam = await createAthlete("sam");
    eric = await createAthlete("eric");
    viewer = await createAthlete("viewer");
  });

  describe("nod rules", () => {
    it("records one nod per athlete per performance and lets it be taken back", async () => {
      const { feedItemId } = await sharePerformance(sam, "Hill sprints");

      const first = await nodFeedItem(viewer, feedItemId);
      const second = await nodFeedItem(viewer, feedItemId);
      expect(first).toEqual({ nodded: true, stats: { nods: 1, comments: 0 } });
      expect(second.stats.nods).toBe(1);

      const removed = await unnodFeedItem(viewer, feedItemId);
      expect(removed).toEqual({ nodded: false, stats: { nods: 0, comments: 0 } });
    });

    it("credits each performance separately, even of the same workout", async () => {
      const samRun = await sharePerformance(sam, "Same workout");
      const ericRun = await sharePerformance(eric, "Same workout");

      await nodFeedItem(viewer, samRun.feedItemId);

      expect((await nodFeedItem(eric, samRun.feedItemId)).stats.nods).toBe(2);
      expect((await nodFeedItem(viewer, ericRun.feedItemId)).stats.nods).toBe(1);
    });

    it("refuses a nod on one's own performance", async () => {
      const { feedItemId } = await sharePerformance(sam, "Own run");
      await expect(nodFeedItem(sam, feedItemId)).rejects.toMatchObject({
        status: 422,
        code: "E.FEED.SELF_NOD",
      });
    });

    it("allows followers-only performances to followers only", async () => {
      const { feedItemId } = await sharePerformance(sam, "Followers run", "followers");
      await expect(nodFeedItem(viewer, feedItemId)).rejects.toMatchObject({
        status: 403,
        code: "E.FEED.NOT_PUBLIC",
      });

      await db("followers").insert({ follower_id: viewer, following_id: sam });
      expect((await nodFeedItem(viewer, feedItemId)).nodded).toBe(true);
    });

    it("refuses a nod across a block, in either direction", async () => {
      const { feedItemId } = await sharePerformance(sam, "Blocked run");
      await db("user_blocks").insert({ blocker_id: sam, blocked_id: viewer });
      await expect(nodFeedItem(viewer, feedItemId)).rejects.toMatchObject({
        status: 403,
        code: "E.FEED.BLOCKED",
      });
    });

    it("refuses a nod once the performance is no longer shared", async () => {
      const { feedItemId, sessionId } = await sharePerformance(sam, "Withdrawn run");
      await db("sessions").where({ id: sessionId }).update({ visibility: "private" });
      await expect(nodFeedItem(viewer, feedItemId)).rejects.toMatchObject({
        status: 403,
        code: "E.FEED.NOT_PUBLIC",
      });

      await db("feed_items").where({ id: feedItemId }).update({ deleted_at: new Date() });
      await expect(nodFeedItem(viewer, feedItemId)).rejects.toMatchObject({
        status: 404,
        code: "E.FEED.ITEM_NOT_FOUND",
      });
    });
  });

  describe("calendar month window", () => {
    it("is the UTC calendar month, half-open", () => {
      const window = calendarMonthWindow(new Date("2026-12-31T23:59:59.999Z"));
      expect(window.start.toISOString()).toBe("2026-12-01T00:00:00.000Z");
      expect(window.end.toISOString()).toBe("2027-01-01T00:00:00.000Z");
    });
  });

  describe("Billboard", () => {
    const now = new Date("2026-12-15T12:00:00.000Z");
    const inMonth = (day: number, hour = 9) => new Date(Date.UTC(2026, 11, day, hour));

    it("ranks this month's nods only, at the month's edges", async () => {
      const run = await sharePerformance(sam, "Edge run");
      await nodAt(run.feedItemId, viewer, new Date("2026-11-30T23:59:59.999Z"));
      await nodAt(run.feedItemId, eric, new Date("2026-12-01T00:00:00.000Z"));

      const board = await getBillboard(viewer, { now });

      expect(board.period).toEqual({
        start: "2026-12-01T00:00:00.000Z",
        end: "2027-01-01T00:00:00.000Z",
      });
      expect(board.performances).toHaveLength(1);
      expect(board.performances[0]).toMatchObject({
        rank: 1,
        periodNods: 1,
        feedItemId: run.feedItemId,
        stats: { nods: 2, viewerHasNodded: true },
      });

      const january = await getBillboard(viewer, { now: new Date("2027-01-01T00:00:00.000Z") });
      expect(january.performances).toEqual([]);
      expect(january.athleteOfMonth).toBeNull();
    });

    it("ranks by nods, then by who reached the count first, and names the athlete of the month", async () => {
      const third = await createAthlete("third");
      const samA = await sharePerformance(sam, "Sam A");
      const samB = await sharePerformance(sam, "Sam B");
      const ericRun = await sharePerformance(eric, "Eric run");

      // Eric's run and Sam A both get two nods; Eric's reached two first.
      await nodAt(ericRun.feedItemId, viewer, inMonth(2));
      await nodAt(ericRun.feedItemId, third, inMonth(3));
      await nodAt(samA.feedItemId, viewer, inMonth(2));
      await nodAt(samA.feedItemId, third, inMonth(4));
      await nodAt(samB.feedItemId, viewer, inMonth(5));

      const board = await getBillboard(viewer, { now });

      expect(board.performances.map((item) => [item.feedItemId, item.periodNods])).toEqual([
        [ericRun.feedItemId, 2],
        [samA.feedItemId, 2],
        [samB.feedItemId, 1],
      ]);
      expect(board.performances.map((item) => item.rank)).toEqual([1, 2, 3]);
      expect(board.athleteOfMonth).toMatchObject({ user: { id: sam }, periodNods: 3 });
    });

    it("puts the lower id first when performances and athletes tie completely", async () => {
      const runs = [await sharePerformance(sam, "Sam"), await sharePerformance(eric, "Eric")];
      for (const { feedItemId } of runs) {
        await nodAt(feedItemId, viewer, inMonth(2));
      }

      const board = await getBillboard(viewer, { now });

      expect(board.performances.map((item) => item.feedItemId)).toEqual(
        runs.map((run) => run.feedItemId).sort(),
      );
      expect(board.athleteOfMonth?.user.id).toBe([sam, eric].sort()[0]);
    });

    it("counts only public performances by active owners, without self-nods or blocks", async () => {
      const blocked = await createAthlete("blocked");
      const suspended = await createAthlete("suspended");
      const counted = await sharePerformance(sam, "Counted");
      const followersOnly = await sharePerformance(eric, "Followers only", "followers");
      const blockedRun = await sharePerformance(blocked, "Blocked");
      const suspendedRun = await sharePerformance(suspended, "Suspended");
      const withdrawn = await sharePerformance(eric, "Withdrawn");

      for (const item of [followersOnly, blockedRun, suspendedRun, withdrawn]) {
        await nodAt(item.feedItemId, viewer, inMonth(2));
        await nodAt(item.feedItemId, sam, inMonth(3));
      }
      await nodAt(counted.feedItemId, eric, inMonth(2));
      // A nod on one's own performance, as old likes allowed, never counts.
      await nodAt(counted.feedItemId, sam, inMonth(3));

      await db("user_blocks").insert({ blocker_id: viewer, blocked_id: blocked });
      await db("users").where({ id: suspended }).update({ status: "suspended" });
      await db("feed_items").where({ id: withdrawn.feedItemId }).update({ deleted_at: new Date() });

      const board = await getBillboard(viewer, { now });

      expect(board.performances.map((item) => [item.feedItemId, item.periodNods])).toEqual([
        [counted.feedItemId, 1],
      ]);
      expect(board.athleteOfMonth).toMatchObject({ user: { id: sam }, periodNods: 1 });
    });

    it("returns at most the requested number of performances", async () => {
      for (let index = 0; index < 3; index += 1) {
        const run = await sharePerformance(sam, `Run ${index}`);
        await nodAt(run.feedItemId, viewer, inMonth(2 + index));
      }
      expect((await getBillboard(viewer, { now, limit: 2 })).performances).toHaveLength(2);
    });
  });

  describe("HTTP routes", () => {
    let athlete: SignedInAthlete;

    beforeEach(async () => {
      athlete = await signInNewAthlete(app, "nodder");
    });

    it("nods, reports the count in the feed and on the Billboard, and takes it back", async () => {
      const { feedItemId } = await sharePerformance(sam, "Shared run");

      const nod = await request(app)
        .post(`/api/v1/feed/item/${feedItemId}/nod`)
        .set("Authorization", athlete.bearer);
      expect(nod.status).toBe(200);
      expect(nod.body).toEqual({ nodded: true, stats: { nods: 1, comments: 0 } });

      const feed = await request(app)
        .get("/api/v1/feed?scope=public")
        .set("Authorization", athlete.bearer);
      expect(feed.status).toBe(200);
      expect(feed.body.items[0].stats).toMatchObject({ nods: 1, viewerHasNodded: true });

      const board = await request(app)
        .get("/api/v1/feed/billboard")
        .set("Authorization", athlete.bearer);
      expect(board.status).toBe(200);
      expect(board.body.performances[0]).toMatchObject({ feedItemId, periodNods: 1 });
      expect(board.body.athleteOfMonth).toMatchObject({ user: { id: sam }, periodNods: 1 });

      const unnod = await request(app)
        .delete(`/api/v1/feed/item/${feedItemId}/nod`)
        .set("Authorization", athlete.bearer);
      expect(unnod.status).toBe(200);
      expect(unnod.body).toEqual({ nodded: false, stats: { nods: 0, comments: 0 } });
    });

    it("no longer serves the like routes", async () => {
      const { feedItemId } = await sharePerformance(sam, "Shared run");
      const like = await request(app)
        .post(`/api/v1/feed/item/${feedItemId}/like`)
        .set("Authorization", athlete.bearer);
      expect(like.status).toBe(404);
    });

    it("requires sign-in for the Billboard", async () => {
      const response = await request(app).get("/api/v1/feed/billboard");
      expect(response.status).toBe(401);
    });
  });
});
