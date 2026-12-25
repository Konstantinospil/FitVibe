import { it, expect, beforeAll, beforeEach } from "@jest/globals";
import request from "supertest";
import { v4 as uuidv4 } from "uuid";
import app from "../../../apps/backend/src/app.js";
import db from "../../../apps/backend/src/db/index.js";
import {
  ensureRolesSeeded,
  ensureUsernameColumnExists,
  truncateAll,
} from "../../setup/test-helpers.js";
import { describeWithTestDatabase } from "../../setup/db-availability.js";
import { signInNewAthlete, type SignedInAthlete } from "../test-helpers/athlete-session.js";

type Entry = { rank: number; user: { id: string }; points: number };
type Board = { leaderboard: Entry[]; viewer: Entry | null; scope: string; period: string };

const LAST_YEAR_MS = 366 * 86_400_000;

/** Opt-in leaderboards (ADR-048, ADR-062) and the follow rules (US-3.5). */
describeWithTestDatabase("Integration: leaderboards and follows", () => {
  let viewer: SignedInAthlete;
  let rival: SignedInAthlete;
  let quiet: SignedInAthlete;

  const aliasOf = async (athlete: SignedInAthlete) =>
    (await db("profiles").where({ user_id: athlete.userId }).first<{ alias: string }>("alias"))!
      .alias;

  const award = (athlete: SignedInAthlete, points: number, awardedAt = new Date()) =>
    db("user_points").insert({
      id: uuidv4(),
      user_id: athlete.userId,
      source_type: "test",
      points,
      awarded_at: awardedAt,
    });

  const setPrivacy = async (athlete: SignedInAthlete, body: Record<string, unknown>) => {
    const response = await request(app)
      .patch("/api/v1/users/me/privacy")
      .set("Authorization", athlete.bearer)
      .send(body);
    expect(response.status).toBe(200);
    return response.body as Record<string, unknown>;
  };

  const board = async (query = "") => {
    const response = await request(app)
      .get(`/api/v1/feed/leaderboard${query}`)
      .set("Authorization", viewer.bearer);
    expect(response.status).toBe(200);
    return response.body as Board;
  };

  const follow = async (from: SignedInAthlete, to: SignedInAthlete) =>
    request(app)
      .post(`/api/v1/feed/users/${await aliasOf(to)}/follow`)
      .set("Authorization", from.bearer);

  const idsOn = (result: Board) => result.leaderboard.map((entry) => entry.user.id);

  beforeAll(async () => {
    await ensureUsernameColumnExists();
  });

  beforeEach(async () => {
    const { env } = await import("../../../apps/backend/src/config/env.js");
    (env as { readOnlyMode: boolean }).readOnlyMode = false;
    await truncateAll();
    await ensureRolesSeeded();
    viewer = await signInNewAthlete(app, "board-viewer");
    rival = await signInNewAthlete(app, "board-rival");
    quiet = await signInNewAthlete(app, "board-quiet");
    await award(viewer, 10);
    await award(rival, 30);
    await award(quiet, 50);
  });

  it("lists only athletes who opted in, plus the viewer's own place", async () => {
    expect(idsOn(await board())).toEqual([viewer.userId]);

    expect(await setPrivacy(rival, { showOnLeaderboard: true })).toMatchObject({
      showOnLeaderboard: true,
    });
    const result = await board();

    expect(idsOn(result)).toEqual([rival.userId, viewer.userId]);
    expect(result.viewer).toMatchObject({ rank: 2, points: 10 });

    // Turning it off takes effect on the next request.
    await setPrivacy(rival, { showOnLeaderboard: false });
    expect(idsOn(await board())).toEqual([viewer.userId]);
  });

  it("keeps the viewer's own place beyond the limit without lengthening the board", async () => {
    await setPrivacy(rival, { showOnLeaderboard: true });

    const result = await board("?limit=1");

    expect(idsOn(result)).toEqual([rival.userId]);
    expect(result.viewer).toMatchObject({ rank: 2, user: { id: viewer.userId } });
  });

  it("counts only the current period and leaves out suspended and blocked athletes", async () => {
    await setPrivacy(rival, { showOnLeaderboard: true });
    await setPrivacy(quiet, { showOnLeaderboard: true });
    await award(viewer, 1000, new Date(Date.now() - LAST_YEAR_MS));
    expect((await board("?period=month")).viewer?.points).toBe(10);

    await db("users").where({ id: quiet.userId }).update({ status: "suspended" });
    await db("user_blocks").insert({ blocker_id: rival.userId, blocked_id: viewer.userId });

    expect(idsOn(await board())).toEqual([viewer.userId]);
  });

  it("limits the friends board to followed athletes who opted in", async () => {
    await setPrivacy(rival, { showOnLeaderboard: true });
    await setPrivacy(quiet, { showOnLeaderboard: true });
    expect((await follow(viewer, rival)).status).toBeLessThan(300);

    expect(idsOn(await board("?scope=friends"))).toEqual([rival.userId, viewer.userId]);
  });

  it("refuses following yourself, a blocked athlete or one who doesn't allow followers", async () => {
    expect((await follow(viewer, viewer)).status).toBe(422);

    await setPrivacy(rival, { allowFollowers: false });
    const closed = await follow(viewer, rival);
    expect(closed.status).toBe(403);
    expect((closed.body as { error: { code: string } }).error.code).toBe(
      "E.FEED.FOLLOW_NOT_ALLOWED",
    );

    await db("user_blocks").insert({ blocker_id: quiet.userId, blocked_id: viewer.userId });
    expect((await follow(viewer, quiet)).status).toBe(403);
    expect(await db("followers").where({ follower_id: viewer.userId })).toHaveLength(0);
  });
});
