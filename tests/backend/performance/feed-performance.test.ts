import { afterAll, beforeAll, beforeEach, expect, it } from "@jest/globals";
import request from "supertest";
import { v4 as uuidv4 } from "uuid";
import app from "../../../apps/backend/src/app.js";
import db from "../../../apps/backend/src/db/index.js";
import { clearRateLimiters } from "../../../apps/backend/src/middlewares/rate-limit.js";
import {
  truncateAll,
  ensureRolesSeeded,
  ensureUsernameColumnExists,
} from "../../setup/test-helpers.js";
import { describeWithTestDatabase } from "../../setup/db-availability.js";
import { signInNewAthlete, type SignedInAthlete } from "../test-helpers/athlete-session.js";

const TARGET_P95_MS = 400;
const SHARED_WORKOUTS = 1000;
const REQUESTS = 100;
const WARM_UP_REQUESTS = 5;
const PAGE_SIZE = 20;
const INSERT_CHUNK = 500;
const HOUR_MS = 3_600_000;
const TITLES = ["Leg day", "Squat session", "Easy run", "Upper body"];
const EXERCISES = ["Front squat", "Deadlift", "Running", "Bench press", "Squat"];

/** Feed response time over HTTP against a real database (US-3.1-AC04, ADR-070). */
describeWithTestDatabase("Performance: Feed Endpoint", () => {
  let owner: SignedInAthlete;
  let viewer: SignedInAthlete;

  beforeAll(async () => {
    await ensureUsernameColumnExists();
    await truncateAll();
    await ensureRolesSeeded();
    owner = await signInNewAthlete(app, "feed-speed-owner");
    viewer = await signInNewAthlete(app, "feed-speed-viewer");

    const workouts = Array.from({ length: SHARED_WORKOUTS }, (_, index) => ({
      id: uuidv4(),
      title: `${TITLES[index % TITLES.length]} ${index}`,
      at: new Date(Date.now() - (index + 1) * HOUR_MS).toISOString(),
    }));
    await db.batchInsert(
      "sessions",
      workouts.map(({ id, title, at }) => ({
        id,
        owner_id: owner.userId,
        title,
        planned_at: at,
        completed_at: at,
        status: "completed",
        visibility: "public",
      })),
      INSERT_CHUNK,
    );
    await db.batchInsert(
      "session_exercises",
      workouts.flatMap(({ id }) =>
        EXERCISES.map((name, index) => ({
          id: uuidv4(),
          session_id: id,
          order_index: index + 1,
          exercise_name: name,
        })),
      ),
      INSERT_CHUNK,
    );
    await db.batchInsert(
      "feed_items",
      workouts.map(({ id, at }) => ({
        id: uuidv4(),
        owner_id: owner.userId,
        session_id: id,
        visibility: "public",
        published_at: at,
      })),
      INSERT_CHUNK,
    );
  }, 60_000);

  beforeEach(() => {
    clearRateLimiters();
  });

  afterAll(async () => {
    await truncateAll();
  });

  it.each([
    ["the first page", {}],
    ["a late page", { offset: SHARED_WORKOUTS - PAGE_SIZE }],
    ["popularity", { sort: "popularity" }],
    ["a search by relevance", { q: "squat", sort: "relevance" }],
  ])(
    "answers %s within the p95 target",
    async (_name, query) => {
      const times: number[] = [];
      for (let index = 0; index < WARM_UP_REQUESTS + REQUESTS; index += 1) {
        const start = performance.now();
        const response = await request(app)
          .get("/api/v1/feed")
          .set("Authorization", viewer.bearer)
          .query({ limit: PAGE_SIZE, ...query });
        const elapsed = performance.now() - start;
        expect(response.status).toBe(200);
        expect(response.body.items).toHaveLength(PAGE_SIZE);
        if (index >= WARM_UP_REQUESTS) {
          times.push(elapsed);
        }
      }
      times.sort((a, b) => a - b);
      const p95 = times[Math.ceil(times.length * 0.95) - 1];
      expect(p95).toBeLessThanOrEqual(TARGET_P95_MS);
    },
    60_000,
  );
});
