import { it, expect, beforeAll, beforeEach, afterEach } from "@jest/globals";
import { randomUUID } from "node:crypto";
import app from "../../../apps/backend/src/app.js";
import db from "../../../apps/backend/src/db/index.js";
import { revokeSessions } from "../../../apps/backend/src/modules/auth/auth.sessions.service.js";
import type { SessionRevokeOptions } from "../../../apps/backend/src/modules/auth/auth.types.js";
import {
  ensureRolesSeeded,
  ensureUsernameColumnExists,
  truncateAll,
} from "../../setup/test-helpers.js";
import { describeWithTestDatabase } from "../../setup/db-availability.js";
import { signInNewAthlete } from "../test-helpers/athlete-session.js";

const HOUR_MS = 3_600_000;

/** Ending sessions saves all of its change or nothing (#278, #808 A6). */
describeWithTestDatabase("Integration: ending sessions is atomic", () => {
  let userId: string;
  let current: string;
  let other: string;

  const addSession = async () => {
    const jti = randomUUID();
    const expires_at = new Date(Date.now() + HOUR_MS).toISOString();
    await db("auth_sessions").insert({ jti, user_id: userId, expires_at });
    await db("refresh_tokens").insert({
      id: randomUUID(),
      user_id: userId,
      token_hash: randomUUID(),
      session_jti: jti,
      expires_at,
    });
    return jti;
  };

  const openSessions = async () =>
    (
      await db("auth_sessions")
        .whereIn("jti", [current, other])
        .whereNull("revoked_at")
        .pluck("jti")
    ).sort();
  const openTokens = async () =>
    (
      await db("refresh_tokens")
        .whereIn("session_jti", [current, other])
        .whereNull("revoked_at")
        .pluck("session_jti")
    ).sort();

  beforeAll(async () => {
    await ensureUsernameColumnExists();
  });

  beforeEach(async () => {
    await truncateAll();
    await ensureRolesSeeded();
    userId = (await signInNewAthlete(app, "athlete")).userId;
    current = await addSession();
    other = await addSession();
  }, 60_000);

  afterEach(async () => {
    await db.raw("DROP TRIGGER IF EXISTS refuse_session_update ON auth_sessions");
    await db.raw("DROP FUNCTION IF EXISTS refuse_session_update()");
  });

  const cases: Array<{ name: string; options: () => SessionRevokeOptions; left: () => string[] }> =
    [
      { name: "one session", options: () => ({ sessionId: other }), left: () => [current] },
      {
        name: "all other sessions",
        options: () => ({ revokeOthers: true, currentSessionId: current }),
        left: () => [current],
      },
      { name: "all sessions", options: () => ({ revokeAll: true }), left: () => [] },
    ];

  it.each(cases)("ends $name together with the refresh tokens", async ({ options, left }) => {
    await revokeSessions(userId, options());

    expect(await openSessions()).toEqual(left());
    expect(await openTokens()).toEqual(left());
  });

  it.each(cases)("changes nothing when ending $name fails halfway", async ({ options }) => {
    // The refresh tokens are updated first; this makes the second write fail.
    await db.raw(`
      CREATE FUNCTION refuse_session_update() RETURNS trigger LANGUAGE plpgsql AS
      $$ BEGIN RAISE EXCEPTION 'refused by the test'; END $$;
      CREATE TRIGGER refuse_session_update BEFORE UPDATE ON auth_sessions
      FOR EACH ROW EXECUTE FUNCTION refuse_session_update();
    `);

    await expect(revokeSessions(userId, options())).rejects.toThrow("refused by the test");

    expect(await openSessions()).toEqual([current, other].sort());
    expect(await openTokens()).toEqual([current, other].sort());
  });
});
