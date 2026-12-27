import { describe, it, expect, beforeAll, beforeEach } from "@jest/globals";
import request from "supertest";
import { v4 as uuidv4 } from "uuid";
import app from "../../../apps/backend/src/app.js";
import db from "../../../apps/backend/src/db/index.js";
import {
  AGE_RESTRICTED_CODE,
  latestAdultBirthDate,
} from "../../../apps/backend/src/modules/users/users.age-policy.js";
import {
  ensureRolesSeeded,
  ensureUsernameColumnExists,
  truncateAll,
} from "../../setup/test-helpers.js";
import { describeWithTestDatabase } from "../../setup/db-availability.js";
import { signInNewAthlete, type SignedInAthlete } from "../test-helpers/athlete-session.js";

const HOUR = 60 * 60 * 1000;

/** A date of birth that is one day too young to be an adult today (UTC). */
function minorDateOfBirth(): string {
  const latest = new Date(`${latestAdultBirthDate()}T00:00:00.000Z`);
  latest.setUTCDate(latest.getUTCDate() + 1);
  return latest.toISOString().slice(0, "YYYY-MM-DD".length);
}

function hoursAgo(hours: number): string {
  return new Date(Date.now() - hours * HOUR).toISOString();
}

function expectAgeRestricted(response: request.Response): void {
  expect(response.status).toBe(403);
  expect(response.body.error.code).toBe(AGE_RESTRICTED_CODE);
}

/**
 * Age-based access against real Postgres (FR-017, ADR-054 §8, ADR-056):
 * US-24.2-AC02. Minors and accounts without a date of birth can't share beyond
 * private, publish, create share links, share workouts publicly or comment;
 * everything else stays open. Adults are unaffected.
 */
describeWithTestDatabase("Integration: age-based access (FR-017, US-24.2-AC02)", () => {
  let adult: SignedInAthlete;
  let adultAlias: string;
  /** The adult's completed public session, published on the feed. */
  let adultSessionId: string;
  let adultFeedItemId: string;
  /** A catalogue exercise, so a logged session can be saved as a workout. */
  let exerciseId: string;

  async function logSession(
    athlete: SignedInAthlete,
    visibility: string,
    title = "Morning run",
  ): Promise<request.Response> {
    return request(app)
      .post("/api/v1/sessions")
      .set("Authorization", athlete.bearer)
      .send({
        status: "completed",
        visibility,
        title,
        planned_at: hoursAgo(2),
        exercises: [{ order: 1, exercise_id: exerciseId, sets: [{ order: 1, reps: 5 }] }],
      });
  }

  function createShareLink(athlete: SignedInAthlete, sessionId: string): request.Test {
    return request(app)
      .post("/api/v1/share-links")
      .set("Authorization", athlete.bearer)
      .send({ session_id: sessionId });
  }

  async function feedItemIdOf(sessionId: string): Promise<string | undefined> {
    const row = await db("feed_items")
      .where({ session_id: sessionId })
      .first<{ id: string } | undefined>("id");
    return row?.id;
  }

  /** Simulates a session the account shared before the gate existed. */
  async function sharedBeforeTheGate(
    athlete: SignedInAthlete,
    status: "planned" | "completed",
  ): Promise<string> {
    const created = await request(app)
      .post("/api/v1/sessions")
      .set("Authorization", athlete.bearer)
      .send(
        status === "completed"
          ? { status, visibility: "private", title: "Old share", planned_at: hoursAgo(3) }
          : { visibility: "private", title: "Old plan", planned_at: hoursAgo(-24) },
      );
    expect(created.status).toBe(201);
    await db("sessions").where({ id: created.body.id }).update({ visibility: "public" });
    return created.body.id as string;
  }

  beforeAll(async () => {
    await ensureUsernameColumnExists();
  });

  beforeEach(async () => {
    const { env } = await import("../../../apps/backend/src/config/env.js");
    (env as { readOnlyMode: boolean }).readOnlyMode = false;
    await truncateAll();
    await ensureRolesSeeded();
    await db("exercise_types")
      .insert({ code: "strength", name: "Strength", description: "Strength training" })
      .onConflict("code")
      .ignore();
    exerciseId = uuidv4();
    await db("exercises").insert({
      id: exerciseId,
      name: "Back Squat",
      type_code: "strength",
      owner_id: null,
      is_public: true,
    });
    adult = await signInNewAthlete(app, "adult");
    const profile = await db("profiles")
      .where({ user_id: adult.userId })
      .first<{ alias: string }>("alias");
    adultAlias = profile.alias;
    const logged = await logSession(adult, "public", "Adult's shared run");
    expect(logged.status).toBe(201);
    adultSessionId = logged.body.id as string;
    const feedItemId = await feedItemIdOf(adultSessionId);
    expect(feedItemId).toBeDefined();
    adultFeedItemId = feedItemId as string;
  });

  describe.each([
    ["a minor", () => minorDateOfBirth()],
    ["an account without a date of birth", () => null],
  ])("for %s", (_label, dateOfBirth) => {
    let restricted: SignedInAthlete;

    beforeEach(async () => {
      restricted = await signInNewAthlete(app, "restricted", { dateOfBirth: dateOfBirth() });
    });

    describe("gated actions are refused and change nothing", () => {
      it.each(["public", "followers", "link"])(
        "refuses creating a session with visibility %s",
        async (visibility) => {
          const response = await logSession(restricted, visibility);
          expectAgeRestricted(response);
          const [{ count }] = await db("sessions")
            .where({ owner_id: restricted.userId })
            .count<{ count: string }[]>("* as count");
          expect(Number(count)).toBe(0);
        },
      );

      it("refuses sharing an existing session, and keeps it private", async () => {
        const created = await logSession(restricted, "private");
        expect(created.status).toBe(201);

        for (const visibility of ["public", "followers", "link"]) {
          const response = await request(app)
            .patch(`/api/v1/sessions/${created.body.id}`)
            .set("Authorization", restricted.bearer)
            .send({ visibility });
          expectAgeRestricted(response);
        }

        const row = await db("sessions")
          .where({ id: created.body.id })
          .first<{ visibility: string }>("visibility");
        expect(row.visibility).toBe("private");
        expect(await feedItemIdOf(created.body.id)).toBeUndefined();
      });

      it("refuses publishing and share links, and publishes nothing", async () => {
        const sessionId = await sharedBeforeTheGate(restricted, "completed");

        expectAgeRestricted(
          await request(app)
            .post(`/api/v1/feed/session/${sessionId}/publish`)
            .set("Authorization", restricted.bearer),
        );
        expectAgeRestricted(await createShareLink(restricted, sessionId));
        expect(await feedItemIdOf(sessionId)).toBeUndefined();
        expect(await db("session_share_links").where({ session_id: sessionId })).toEqual([]);
      });

      it("refuses commenting, and stores no comment", async () => {
        const response = await request(app)
          .post(`/api/v1/feed/item/${adultFeedItemId}/comments`)
          .set("Authorization", restricted.bearer)
          .send({ body: "Great run!" });
        expectAgeRestricted(response);
        const [{ count }] = await db("feed_comments")
          .where({ feed_item_id: adultFeedItemId })
          .count<{ count: string }[]>("* as count");
        expect(Number(count)).toBe(0);
      });

      it("refuses sharing a workout publicly, but allows renaming it", async () => {
        const session = await logSession(restricted, "private", "Hill repeats");
        const saved = await request(app)
          .post("/api/v1/workouts")
          .set("Authorization", restricted.bearer)
          .send({ session_id: session.body.id });
        expect(saved.status).toBe(201);
        expect(saved.body.visibility).toBe("private");

        const shared = await request(app)
          .patch(`/api/v1/workouts/${saved.body.id}`)
          .set("Authorization", restricted.bearer)
          .send({ visibility: "public" });
        expectAgeRestricted(shared);

        const renamed = await request(app)
          .patch(`/api/v1/workouts/${saved.body.id}`)
          .set("Authorization", restricted.bearer)
          .send({ name: "Hill repeats v2", visibility: "private" });
        expect(renamed.status).toBe(200);
        expect(renamed.body).toMatchObject({ name: "Hill repeats v2", visibility: "private" });
      });
    });

    describe("sessions shared before the gate (ADR-056)", () => {
      it("lets the athlete stop sharing", async () => {
        const sessionId = await sharedBeforeTheGate(restricted, "completed");
        const response = await request(app)
          .patch(`/api/v1/sessions/${sessionId}`)
          .set("Authorization", restricted.bearer)
          .send({ visibility: "private" });
        expect(response.status).toBe(200);
        expect(response.body.visibility).toBe("private");
      });

      it("doesn't publish one when it is completed", async () => {
        const sessionId = await sharedBeforeTheGate(restricted, "planned");
        const response = await request(app)
          .patch(`/api/v1/sessions/${sessionId}`)
          .set("Authorization", restricted.bearer)
          .send({ status: "completed" });
        expect(response.status).toBe(200);
        expect(await feedItemIdOf(sessionId)).toBeUndefined();
      });

      it("makes a copy private instead of sharing it again", async () => {
        const sessionId = await sharedBeforeTheGate(restricted, "completed");
        const copy = await request(app)
          .post(`/api/v1/sessions/${sessionId}/clone`)
          .set("Authorization", restricted.bearer)
          .send({});
        expect(copy.status).toBe(201);
        expect(copy.body.visibility).toBe("private");

        const sharedCopy = await request(app)
          .post(`/api/v1/sessions/${sessionId}/clone`)
          .set("Authorization", restricted.bearer)
          .send({ visibility: "public" });
        expectAgeRestricted(sharedCopy);
      });
    });

    describe("open features keep working", () => {
      it("reads the feed, the Billboard and comments", async () => {
        const feed = await request(app)
          .get("/api/v1/feed?scope=public")
          .set("Authorization", restricted.bearer);
        expect(feed.status).toBe(200);

        const board = await request(app)
          .get("/api/v1/feed/billboard")
          .set("Authorization", restricted.bearer);
        expect(board.status).toBe(200);

        const comments = await request(app)
          .get(`/api/v1/feed/item/${adultFeedItemId}/comments`)
          .set("Authorization", restricted.bearer);
        expect(comments.status).toBe(200);
      });

      it("nods, bookmarks, copies and follows", async () => {
        const nod = await request(app)
          .post(`/api/v1/feed/item/${adultFeedItemId}/nod`)
          .set("Authorization", restricted.bearer);
        expect(nod.status).toBe(200);

        const bookmark = await request(app)
          .post(`/api/v1/feed/session/${adultSessionId}/bookmark`)
          .set("Authorization", restricted.bearer);
        expect(bookmark.status).toBeLessThan(300);

        const copy = await request(app)
          .post(`/api/v1/feed/session/${adultSessionId}/clone`)
          .set("Authorization", restricted.bearer)
          .send({});
        expect(copy.status).toBe(201);

        const follow = await request(app)
          .post(`/api/v1/feed/users/${adultAlias}/follow`)
          .set("Authorization", restricted.bearer);
        expect(follow.status).toBe(200);
      });

      it("keeps private logging open", async () => {
        const response = await logSession(restricted, "private");
        expect(response.status).toBe(201);
        expect(response.body.visibility).toBe("private");
      });
    });
  });

  describe("for an adult", () => {
    it("shares, publishes, creates share links, comments and shares workouts", async () => {
      const logged = await logSession(adult, "followers", "Tempo run");
      expect(logged.status).toBe(201);
      expect(await feedItemIdOf(logged.body.id)).toBeDefined();

      const publish = await request(app)
        .post(`/api/v1/feed/session/${adultSessionId}/publish`)
        .set("Authorization", adult.bearer);
      expect(publish.status).toBe(201);
      expect(publish.body.feedItemId).toBe(adultFeedItemId);

      const link = await createShareLink(adult, adultSessionId);
      expect(link.status).toBe(201);

      const comment = await request(app)
        .post(`/api/v1/feed/item/${adultFeedItemId}/comments`)
        .set("Authorization", adult.bearer)
        .set("Idempotency-Key", uuidv4())
        .send({ body: "Felt strong today" });
      expect(comment.status).toBe(201);

      const saved = await request(app)
        .post("/api/v1/workouts")
        .set("Authorization", adult.bearer)
        .send({ session_id: adultSessionId });
      expect(saved.status).toBe(201);
      const shared = await request(app)
        .patch(`/api/v1/workouts/${saved.body.id}`)
        .set("Authorization", adult.bearer)
        .send({ visibility: "public" });
      expect(shared.status).toBe(200);
      expect(shared.body.visibility).toBe("public");
    });

    it("keeps an inherited shared visibility on a copy", async () => {
      const copy = await request(app)
        .post(`/api/v1/sessions/${adultSessionId}/clone`)
        .set("Authorization", adult.bearer)
        .send({});
      expect(copy.status).toBe(201);
      expect(copy.body.visibility).toBe("public");
    });
  });
});
