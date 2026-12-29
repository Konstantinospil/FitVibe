import { it, expect, beforeAll, beforeEach } from "@jest/globals";
import request from "supertest";
import app from "../../../apps/backend/src/app.js";
import { db as appDb } from "../../../apps/backend/src/db/connection.js";
import db from "../../../apps/backend/src/db/index.js";
import {
  collectUserData,
  TABLES_NOT_EXPORTED,
} from "../../../apps/backend/src/modules/users/users.export.service.js";
import {
  ensureRolesSeeded,
  ensureUsernameColumnExists,
  truncateAll,
} from "../../setup/test-helpers.js";
import { describeWithTestDatabase } from "../../setup/db-availability.js";
import { signInNewAthlete, type SignedInAthlete } from "../test-helpers/athlete-session.js";

const EXPORT = "/api/v1/users/me/export";

/** US-6.1 and ADR-076: the export is complete, private and holds no secrets. */
describeWithTestDatabase("Integration: personal data export", () => {
  let athlete: SignedInAthlete;
  let other: SignedInAthlete;

  beforeAll(async () => {
    await ensureUsernameColumnExists();
  });

  beforeEach(async () => {
    await truncateAll();
    await ensureRolesSeeded();
    athlete = await signInNewAthlete(app, "exporter");
    other = await signInNewAthlete(app, "neighbour");
  }, 60_000);

  it("reads every table that refers to a user, or says why not", async () => {
    // One workout, so the tables below sessions are read too.
    const now = new Date().toISOString();
    await db("sessions").insert({ owner_id: athlete.userId, planned_at: now, status: "planned" });

    const { rows } = await db.raw<{ rows: Array<{ name: string }> }>(`
      WITH RECURSIVE personal AS (
        SELECT c.conrelid AS id FROM pg_constraint c
        WHERE c.contype = 'f' AND c.confrelid = 'users'::regclass
        UNION
        SELECT c.conrelid FROM pg_constraint c
        JOIN personal p ON p.id = c.confrelid
        WHERE c.contype = 'f' AND p.id IN ('sessions'::regclass, 'session_exercises'::regclass)
      )
      SELECT id::regclass::text AS name FROM personal ORDER BY 1
    `);
    const personal = rows.map(({ name }) => name);
    expect(personal).toContain("exercise_sets");

    const statements: string[] = [];
    const listen = ({ sql }: { sql: string }) => statements.push(sql);
    appDb.on("query", listen);
    try {
      await collectUserData(athlete.userId);
    } finally {
      appDb.removeListener("query", listen);
    }
    const read = new Set(
      statements
        .filter((sql) => sql.startsWith("select"))
        .flatMap((sql) =>
          [...sql.matchAll(/(?:from|join) "([a-z0-9_]+)"/g)].map(([, name]) => name),
        ),
    );

    expect(personal.filter((name) => !read.has(name) && !(name in TABLES_NOT_EXPORTED))).toEqual(
      [],
    );
    // The list of exceptions holds nothing that is exported or gone.
    expect(Object.keys(TABLES_NOT_EXPORTED).filter((name) => read.has(name))).toEqual([]);
    expect(Object.keys(TABLES_NOT_EXPORTED).filter((name) => !personal.includes(name))).toEqual([]);
  });

  it("contains the account data, and nothing of someone else", async () => {
    for (const { userId } of [athlete, other]) {
      await db("contact_messages").insert({
        user_id: userId,
        email: `${userId}@example.com`,
        topic: "Question",
        message: `From ${userId}`,
      });
      await db("user_vibeform_preferences")
        .insert({ user_id: userId, template_code: "standard" })
        .onConflict("user_id")
        .ignore();
    }
    const data = await collectUserData(athlete.userId);
    expect(data.meta.privacyPolicyUrl).toMatch(/^https?:\/\/.+\/privacy$/);
    expect(data.account.contactMessages).toEqual([
      expect.objectContaining({ message: `From ${athlete.userId}` }),
    ]);
    expect(data.account.vibeformPreferences).toMatchObject({ user_id: athlete.userId });
    expect(data.account.signIns.length).toBeGreaterThan(0);
    expect(data.account.activity).toContainEqual(
      expect.objectContaining({ action: "data_export_requested" }),
    );
    expect(JSON.stringify(data)).not.toContain(other.userId);
  });

  it("holds no secrets", async () => {
    await db("user_2fa_settings").insert({
      user_id: athlete.userId,
      totp_secret: "TOP-SECRET-SEED",
      is_enabled: true,
      is_verified: true,
      recovery_email: "backup@example.com",
    });
    const { password_hash: hash } = await db("users").where({ id: athlete.userId }).first();
    const [session] = await db("auth_sessions").where({ user_id: athlete.userId });
    const data = await collectUserData(athlete.userId);
    expect(data.twoFactor).toMatchObject({ isEnabled: true, recoveryEmail: "backup@example.com" });
    const text = JSON.stringify(data);
    for (const secret of ["TOP-SECRET-SEED", hash, session.jti]) {
      expect(text).not.toContain(secret);
    }
  });

  it("is only for the signed-in athlete, and limited per athlete", async () => {
    expect((await request(app).get(EXPORT)).status).toBe(401);
    const download = ({ bearer }: SignedInAthlete) =>
      request(app).get(EXPORT).set("Authorization", bearer);

    // Jest can't run the native import that writes the archive (see the archive
    // service), so the file itself is checked by the browser test.
    await download(athlete);
    await download(athlete);
    expect((await download(athlete)).status).toBe(429);
    expect((await download(other)).status).not.toBe(429);
  });
});
