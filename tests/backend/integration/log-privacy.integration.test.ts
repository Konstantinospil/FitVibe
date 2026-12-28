import { afterEach, beforeAll, beforeEach, expect, it, jest } from "@jest/globals";
import pino from "pino";
import request from "supertest";
import app from "../../../apps/backend/src/app.js";
import { env } from "../../../apps/backend/src/config/env.js";
import { logUserHash } from "../../../apps/backend/src/config/log-privacy.js";
import { logger } from "../../../apps/backend/src/config/logger.js";
import { db as connectionDb } from "../../../apps/backend/src/db/connection.js";
import db from "../../../apps/backend/src/db/index.js";
import {
  ensureRolesSeeded,
  ensureUsernameColumnExists,
  truncateAll,
} from "../../setup/test-helpers.js";
import { describeWithTestDatabase } from "../../setup/db-availability.js";
import { signInNewAthlete, type SignedInAthlete } from "../test-helpers/athlete-session.js";

// The test database has no stored settings, and without them a server that is not
// in test mode refuses every change.
jest.mock("../../../apps/backend/src/modules/system/app-settings.runtime.js", () => ({
  ...jest.requireActual<object>("../../../apps/backend/src/modules/system/app-settings.runtime.js"),
  isEffectiveReadOnly: () => false,
}));

type LogEntry = Record<string, unknown> & { msg?: string };

/** What the server writes while athletes use it (US-9.1-AC01, ADR-077). */
describeWithTestDatabase("Integration: personal data in the server log", () => {
  let athlete: SignedInAthlete;
  let other: SignedInAthlete;
  let lines: string[];
  let personalData: string[];

  const entries = () => lines.map((line) => JSON.parse(line) as LogEntry);
  const requests = () => entries().filter(({ msg }) => msg === "http_request");
  const aliasOf = async ({ userId }: SignedInAthlete) =>
    (await db("profiles").where({ user_id: userId }).first<{ alias: string }>("alias")).alias;
  const emailOf = async ({ userId }: SignedInAthlete) =>
    (await db("user_contacts").where({ user_id: userId, type: "email" }).first<{ value: string }>())
      .value;

  beforeAll(async () => {
    await ensureUsernameColumnExists();
  });

  beforeEach(async () => {
    await truncateAll();
    await ensureRolesSeeded();
    athlete = await signInNewAthlete(app, "loggedathlete");
    other = await signInNewAthlete(app, "loggedother");
    personalData = [
      athlete.userId,
      other.userId,
      await aliasOf(athlete),
      await aliasOf(other),
      await emailOf(athlete),
      await emailOf(other),
    ];
    lines = [];
    // The request log is silent in tests; everything else stays as it is.
    jest.replaceProperty(env, "NODE_ENV", "production");
    const target = logger as unknown as Record<symbol, { write: (line: string) => void }>;
    jest.replaceProperty(target, pino.symbols.streamSym as unknown as symbol, {
      write: (line: string) => {
        lines.push(line);
      },
    });
  }, 60_000);

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it("holds no ID, alias or email of an athlete, whatever they do", async () => {
    const [, , , otherAlias, email] = personalData;
    const signedIn = (path: string) => request(app).get(path).set("Authorization", athlete.bearer);

    await signedIn("/api/v1/users/me");
    await signedIn(`/api/v1/users/${otherAlias}`);
    await signedIn(`/api/v1/users/avatar/${other.userId}`);
    await signedIn(`/api/v1/users/${otherAlias}/no-such-page?token=one-time`);
    await request(app)
      .post(`/api/v1/feed/users/${otherAlias}/follow`)
      .set("Authorization", athlete.bearer);
    await request(app).post("/api/v1/auth/login").send({ email, password: "wrong" });
    await request(app).post("/api/v1/auth/password/forgot").send({ email });

    expect(requests().map(({ route, status }) => `${String(status)} ${String(route)}`)).toEqual([
      "200 /api/v1/users/me",
      "403 /api/v1/users/:id",
      "404 /api/v1/users/avatar/:id",
      "404 /api/v1/users/*",
      "200 /api/v1/feed/users/:alias/follow",
      // A wrong password gets the same answer as an account with two-factor sign-in.
      "200 /api/v1/auth/login",
      "202 /api/v1/auth/password/forgot",
    ]);
    const log = lines.join("");
    for (const value of [...personalData, "one-time"]) {
      expect(log).not.toContain(value);
    }
  });

  it("describes each request and lets support follow one athlete by the hash", async () => {
    const [, , , otherAlias] = personalData;
    const response = await request(app)
      .post(`/api/v1/feed/users/${otherAlias}/follow`)
      .set("Authorization", athlete.bearer)
      .expect(200);

    expect(requests()).toEqual([
      expect.objectContaining({
        level: "info",
        time: expect.any(String),
        requestId: response.get("X-Request-Id"),
        userHash: logUserHash(athlete.userId),
        method: "POST",
        route: "/api/v1/feed/users/:alias/follow",
        status: 200,
        responseTimeMs: expect.any(Number),
      }),
    ]);
  });

  it.each([
    ["the app's", () => connectionDb],
    ["the scripts'", () => db],
  ])("keeps saved values out of failed queries on %s connection", async (_name, connection) => {
    const [, , alias] = personalData;
    await connection()("profiles")
      .where({ user_id: other.userId })
      .update({ alias, date_of_birth: "1990-05-17" })
      .catch((err: unknown) => logger.error({ err }, "Query failed"));

    const [entry] = entries();
    expect(entry).toMatchObject({ level: "error", err: { code: "23505" } });
    for (const value of [...personalData, "1990-05-17"]) {
      expect(lines.join("")).not.toContain(value);
    }
  });
});
