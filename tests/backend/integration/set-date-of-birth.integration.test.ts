import { describe, it, expect, beforeAll, beforeEach } from "@jest/globals";
import request from "supertest";
import app from "../../../apps/backend/src/app.js";
import db from "../../../apps/backend/src/db/index.js";
import { PARAMETER_REGISTRY } from "../../../apps/backend/src/modules/parameters/parameters.registry.js";
import { AUTH_SECURITY_POLICY } from "../../../apps/backend/src/config/security-policy.js";
import { getMe } from "../../../apps/backend/src/modules/users/users.service.js";
import {
  DATE_OF_BIRTH_ALREADY_SET_CODE,
  DATE_OF_BIRTH_SET_AUDIT_ACTION,
} from "../../../apps/backend/src/modules/users/users.date-of-birth.service.js";
import {
  ensureRolesSeeded,
  ensureUsernameColumnExists,
  truncateAll,
} from "../../setup/test-helpers.js";
import { describeWithTestDatabase } from "../../setup/db-availability.js";
import { signInNewAthlete, type SignedInAthlete } from "../test-helpers/athlete-session.js";
import { ADULT_TEST_DATE_OF_BIRTH } from "../test-helpers/age.js";

const ROUTE = "/api/v1/users/me/date-of-birth";
const { maxAgeYears } = AUTH_SECURITY_POLICY.account;
const minAgeYears = PARAMETER_REGISTRY.min_account_age_years.defaultValue;

/** The ISO date `years` years and `days` days before today (UTC). */
function isoDateAgo(years: number, days = 0): string {
  const today = new Date();
  const date = new Date(
    Date.UTC(today.getUTCFullYear() - years, today.getUTCMonth(), today.getUTCDate() - days),
  );
  return date.toISOString().slice(0, "YYYY-MM-DD".length);
}

async function storedDateOfBirth(userId: string): Promise<string | null> {
  const row = await db("profiles")
    .select(db.raw("to_char(date_of_birth, 'YYYY-MM-DD') as date_of_birth"))
    .where({ user_id: userId })
    .first<{ date_of_birth: string | null }>();
  return row.date_of_birth;
}

/**
 * Set-once date of birth against real Postgres (US-24.1-AC01, US-24.1-AC02,
 * #733, ADR-056 §6).
 */
describeWithTestDatabase("Integration: set-once date of birth (US-24.1)", () => {
  let athlete: SignedInAthlete;

  beforeAll(async () => {
    await ensureUsernameColumnExists();
  });

  beforeEach(async () => {
    const { env } = await import("../../../apps/backend/src/config/env.js");
    (env as { readOnlyMode: boolean }).readOnlyMode = false;
    await truncateAll();
    await ensureRolesSeeded();
    athlete = await signInNewAthlete(app, "no-dob", { dateOfBirth: null });
  });

  it("stores a valid date once, shows it to the owner and audits without the date", async () => {
    const before = await request(app).get("/api/v1/users/me").set("Authorization", athlete.bearer);
    expect(before.status).toBe(200);
    expect(before.body.profile.dateOfBirth).toBeNull();
    expect(before.body.profile.isAdult).toBe(false);

    const response = await request(app)
      .put(ROUTE)
      .set("Authorization", athlete.bearer)
      .send({ date_of_birth: ADULT_TEST_DATE_OF_BIRTH });

    expect(response.status).toBe(200);
    expect(response.body.id).toBe(athlete.userId);
    expect(response.body.profile.dateOfBirth).toBe(ADULT_TEST_DATE_OF_BIRTH);
    expect(await storedDateOfBirth(athlete.userId)).toBe(ADULT_TEST_DATE_OF_BIRTH);

    const after = await request(app).get("/api/v1/users/me").set("Authorization", athlete.bearer);
    expect(after.body.profile.dateOfBirth).toBe(ADULT_TEST_DATE_OF_BIRTH);
    expect(after.body.profile.isAdult).toBe(true);

    const audits = await db("audit_log").where({
      actor_user_id: athlete.userId,
      action: DATE_OF_BIRTH_SET_AUDIT_ACTION,
    });
    expect(audits).toHaveLength(1);
    expect(audits[0].entity_id).toBe(athlete.userId);
    expect(JSON.stringify(audits[0])).not.toContain(ADULT_TEST_DATE_OF_BIRTH);
  });

  it("accepts the youngest and the oldest allowed ages", async () => {
    const youngest = await request(app)
      .put(ROUTE)
      .set("Authorization", athlete.bearer)
      .send({ date_of_birth: isoDateAgo(minAgeYears) });
    expect(youngest.status).toBe(200);

    const other = await signInNewAthlete(app, "oldest", { dateOfBirth: null });
    const oldest = await request(app)
      .put(ROUTE)
      .set("Authorization", other.bearer)
      .send({ date_of_birth: isoDateAgo(maxAgeYears) });
    expect(oldest.status).toBe(200);
  });

  it.each([
    ["too young", () => isoDateAgo(minAgeYears, -1)],
    ["too old", () => isoDateAgo(maxAgeYears, 1)],
    ["in the future", () => isoDateAgo(0, -1)],
    ["not a date", () => "15/01/2000"],
    ["an impossible date", () => "2001-02-29"],
  ])("refuses a date that is %s with 422 and stores nothing", async (_label, dateOfBirth) => {
    const response = await request(app)
      .put(ROUTE)
      .set("Authorization", athlete.bearer)
      .send({ date_of_birth: dateOfBirth() });

    expect(response.status).toBe(422);
    expect(response.body.error.code).toBe("E.VALIDATION_ERROR");
    expect(await storedDateOfBirth(athlete.userId)).toBeNull();
  });

  it("refuses extra fields", async () => {
    const response = await request(app)
      .put(ROUTE)
      .set("Authorization", athlete.bearer)
      .send({ date_of_birth: ADULT_TEST_DATE_OF_BIRTH, gender: "female" });
    expect(response.status).toBe(422);
    expect(await storedDateOfBirth(athlete.userId)).toBeNull();
  });

  it("refuses a second set with 409 and keeps the first date", async () => {
    await request(app)
      .put(ROUTE)
      .set("Authorization", athlete.bearer)
      .send({ date_of_birth: ADULT_TEST_DATE_OF_BIRTH });

    const second = await request(app)
      .put(ROUTE)
      .set("Authorization", athlete.bearer)
      .send({ date_of_birth: "1995-05-05" });

    expect(second.status).toBe(409);
    expect(second.body.error.code).toBe(DATE_OF_BIRTH_ALREADY_SET_CODE);
    expect(await storedDateOfBirth(athlete.userId)).toBe(ADULT_TEST_DATE_OF_BIRTH);
  });

  it("refuses an account that registered with a date of birth", async () => {
    const registered = await signInNewAthlete(app, "with-dob");
    const response = await request(app)
      .put(ROUTE)
      .set("Authorization", registered.bearer)
      .send({ date_of_birth: "1995-05-05" });
    expect(response.status).toBe(409);
    expect(await storedDateOfBirth(registered.userId)).toBe(ADULT_TEST_DATE_OF_BIRTH);
  });

  it("lets only one of two simultaneous requests set it", async () => {
    const [first, second] = await Promise.all(
      ["1991-01-01", "1992-02-02"].map((dateOfBirth) =>
        request(app)
          .put(ROUTE)
          .set("Authorization", athlete.bearer)
          .send({ date_of_birth: dateOfBirth }),
      ),
    );
    expect([first.status, second.status].sort()).toEqual([200, 409]);
    const winner = first.status === 200 ? first : second;
    expect(await storedDateOfBirth(athlete.userId)).toBe(winner.body.profile.dateOfBirth);
  });

  it("keeps the profile update refusing date-of-birth changes", async () => {
    const response = await request(app)
      .patch("/api/v1/users/me")
      .set("Authorization", athlete.bearer)
      .send({ date_of_birth: ADULT_TEST_DATE_OF_BIRTH });
    expect(response.status).toBe(403);
    expect(response.body.error.code).toBe("E.USER.IMMUTABLE_FIELD");
    expect(await storedDateOfBirth(athlete.userId)).toBeNull();
  });

  it("requires a signed-in user", async () => {
    const response = await request(app)
      .put(ROUTE)
      .send({ date_of_birth: ADULT_TEST_DATE_OF_BIRTH });
    expect(response.status).toBe(401);
  });

  it("leaves the date out of the view admins and other users get", async () => {
    await request(app)
      .put(ROUTE)
      .set("Authorization", athlete.bearer)
      .send({ date_of_birth: ADULT_TEST_DATE_OF_BIRTH });

    // GET /users/:id (admins) is built by getMe; only /users/me adds the date.
    const view = await getMe(athlete.userId);
    expect(view).not.toBeNull();
    expect(view?.profile).not.toHaveProperty("dateOfBirth");
    expect(view?.profile).not.toHaveProperty("isAdult");
  });
});
