/**
 * Values with a legal effect and the texts that quote them, changed by a legal officer
 * while the server runs (ADR-080, US-19.4).
 */
import type { Response } from "express";
import { authenticator } from "@otplib/preset-default";
import request from "supertest";
import app from "../../../apps/backend/src/app.js";
import db from "../../../apps/backend/src/db/index.js";
import { seed as seedLegalPublications } from "../../../apps/backend/src/db/seeds/005_legal_publications.js";
import { signAccess } from "../../../apps/backend/src/modules/auth/auth.session-tokens.js";
import { loadParameters } from "../../../apps/backend/src/modules/parameters/parameters.runtime.js";
import { TRACKING_CONSENT_VERSION } from "../../../apps/backend/src/modules/consent/tracking-consent.schemas.js";
import type { LegalDraft } from "../../../apps/backend/src/modules/legal/legal.service.js";
import { findNode } from "../../../apps/backend/src/modules/legal/legal.structure.js";
import { purgeUnverifiedAccounts } from "../../../apps/backend/src/services/retention.service.js";
import { describeWithTestDatabase } from "../../setup/db-availability.js";
import {
  ensureRolesSeeded,
  ensureUsernameColumnExists,
  truncateAll,
} from "../../setup/test-helpers.js";
import { getTestValidPassword } from "../test-helpers/test-passwords.js";
import { signInNewAthlete, type SignedInAthlete } from "../test-helpers/athlete-session.js";

// The ZIP library is ESM-only and can't be loaded inside Jest; the rest of the export runs.
jest.mock("../../../apps/backend/src/modules/users/user-data-archive.service.js", () => ({
  writeUserDataArchive: jest.fn(async (res: Response, data: unknown) => {
    res.end(JSON.stringify(data));
  }),
}));

const DAY_MS = 86_400_000;
const REASON = "Advice of 29 December";

const bornYearsAgo = (years: number) => {
  const date = new Date();
  date.setUTCFullYear(date.getUTCFullYear() - years);
  date.setUTCDate(date.getUTCDate() - 1);
  return date.toISOString().slice(0, 10);
};

describeWithTestDatabase("Integration: legal parameters", () => {
  let officer: { bearer: string; userId: string; secret: string };

  /** An account with a role and two-factor sign-in, and a session that used it. */
  const signInAs = async (role: string) => {
    const account = await signInNewAthlete(app, role.replace("_", ""));
    const setup = await request(app)
      .get("/api/v1/auth/2fa/setup")
      .set("Authorization", account.bearer);
    const { secret } = setup.body as { secret: string };
    const enabled = await request(app)
      .post("/api/v1/auth/2fa/enable")
      .set("Authorization", account.bearer)
      .send({ code: authenticator.generate(secret) });
    expect(enabled.status).toBe(200);
    await db("users")
      .where({ id: account.userId })
      .update({ role_code: role, admin_password_policy_verified_at: new Date() });
    const { sid } = JSON.parse(
      Buffer.from(account.token.split(".")[1], "base64url").toString(),
    ) as { sid: string };
    await db("auth_sessions").where({ jti: sid }).update({ revoked_at: null });
    const token = signAccess({ sub: account.userId, role, sid, mfa: true });
    return { userId: account.userId, secret, bearer: `Bearer ${token}` };
  };

  const send = (method: "get" | "post" | "put" | "delete", path: string, bearer: string) =>
    request(app)[method](`/api/v1${path}`).set("Authorization", bearer);

  /** A code can be used once; the tests make several changes within its 30 seconds. */
  const freshCode = async () => {
    await db("privileged_totp_uses").del();
    return authenticator.generate(officer.secret);
  };
  const change = async (changes: Record<string, unknown>, effectiveAt?: Date) =>
    send("post", "/legal/parameters/changes", officer.bearer).send({
      changes,
      reason: REASON,
      effectiveAt: effectiveAt?.toISOString(),
      totpCode: await freshCode(),
    });
  const overview = async () => {
    const response = await send("get", "/legal/parameters", officer.bearer);
    expect(response.status).toBe(200);
    return response.body as {
      parameters: Array<{ key: string; value: unknown }>;
      changes: Array<{ changeId: string; key: string; value: unknown; status: string }>;
    };
  };
  const valueOf = async (key: string) =>
    (await overview()).parameters.find((parameter) => parameter.key === key)?.value;
  const consent = (athlete: SignedInAthlete) =>
    send("post", "/consent/daily-tracking", athlete.bearer).send({
      version: TRACKING_CONSENT_VERSION,
    });

  beforeAll(ensureUsernameColumnExists);

  beforeEach(async () => {
    await truncateAll();
    await db("parameter_versions").del();
    await db("legal_draft_revisions").del();
    await db("translations").where({ namespace: "terms" }).del();
    await db("legal_document_versions").where({ source: "backoffice" }).del();
    await loadParameters();
    await ensureRolesSeeded();
    await seedLegalPublications(db);
    // Accepting legal texts has its own tests.
    await db("legal_document_versions").update({ user_action: "none" });
    officer = await signInAs("legal_officer");
  }, 60_000);

  afterAll(async () => {
    await truncateAll();
    await db("parameter_versions").del();
    await db("legal_draft_revisions").del();
    await db("translations").where({ namespace: "terms" }).del();
    await db("legal_document_versions").where({ source: "backoffice" }).del();
    await db("legal_document_versions").where({ source: "legacy_seed" }).del();
    await loadParameters();
  });

  it("lets legal officers and superadmins in, and nobody else", async () => {
    const superadmin = await signInAs("superadmin");
    const admin = await signInAs("admin");
    const athlete = await signInNewAthlete(app, "reader");
    const statusFor = async (bearer: string) =>
      Promise.all(
        ["/legal/parameters", "/legal/drafts", "/legal/drafts/terms/en", "/legal/publications"].map(
          async (path) => (await send("get", path, bearer)).status,
        ),
      );

    expect(await statusFor(officer.bearer)).toEqual([200, 200, 200, 200]);
    expect(await statusFor(superadmin.bearer)).toEqual([200, 200, 200, 200]);
    expect(await statusFor(admin.bearer)).toEqual([403, 403, 403, 403]);
    expect(await statusFor(athlete.bearer)).toEqual([403, 403, 403, 403]);
    expect((await send("get", "/admin/users/search?q=a", officer.bearer)).status).toBe(403);
  });

  it("lets a superadmin make an athlete a legal officer, and take the role away", async () => {
    const superadmin = await signInAs("superadmin");
    const athlete = await signInNewAthlete(app, "candidate");
    const changeRole = async (userId: string, role: string) => {
      await db("privileged_totp_uses").del();
      return send(
        "post",
        `/admin/superadmin/privileges/admins/${userId}/role`,
        superadmin.bearer,
      ).send({ role, reason: REASON, totpCode: authenticator.generate(superadmin.secret) });
    };
    const roleOf = async (userId: string) =>
      (await db("users").where({ id: userId }).first("role_code")).role_code;
    const sudo = await send("post", "/admin/superadmin/sudo", superadmin.bearer).send({
      password: getTestValidPassword(),
    });
    expect(sudo.status).toBe(200);

    // Without two-factor sign-in, nobody gets access to legal values.
    expect((await changeRole(athlete.userId, "legal_officer")).body.error.code).toBe(
      "SUPERADMIN_PREREQUISITES_NOT_MET",
    );
    const setup = await send("get", "/auth/2fa/setup", athlete.bearer);
    await send("post", "/auth/2fa/enable", athlete.bearer).send({
      code: authenticator.generate((setup.body as { secret: string }).secret),
    });
    expect((await changeRole(athlete.userId, "admin")).status).toBe(400);
    expect((await changeRole(athlete.userId, "legal_officer")).status).toBe(200);
    expect(await roleOf(athlete.userId)).toBe("legal_officer");
    // The old sign-in ended with the old role.
    expect((await send("get", "/users/me", athlete.bearer)).status).toBe(401);
    expect((await changeRole(athlete.userId, "superadmin")).status).toBe(400);
    expect((await changeRole(athlete.userId, "athlete")).status).toBe(200);
    expect(await roleOf(athlete.userId)).toBe("athlete");
  });

  it("applies a change at once, with who, why and what in the audit log", async () => {
    expect(await valueOf("adult_age_years")).toBe(18);
    expect((await change({ adult_age_years: 21 })).status).toBe(201);

    expect(await valueOf("adult_age_years")).toBe(21);
    const options = await request(app).get("/api/v1/auth/register/options");
    expect(options.body).toMatchObject({ ages: { minimumYears: 13, adultYears: 21 } });
    expect(await db("audit_log").where({ action: "parameters_changed" }).first()).toMatchObject({
      actor_user_id: officer.userId,
      metadata: {
        reason: REASON,
        changes: [{ key: "adult_age_years", oldValue: 18, newValue: 21 }],
      },
    });
  });

  it("refuses a used code, a value outside its limits, and ages that don't fit together", async () => {
    const totpCode = await freshCode();
    const body = { changes: { backup_erasure_days: 20 }, reason: REASON, totpCode };
    const first = await send("post", "/legal/parameters/changes", officer.bearer).send(body);
    expect(first.status).toBe(201);
    const again = await send("post", "/legal/parameters/changes", officer.bearer).send({
      ...body,
      changes: { backup_erasure_days: 30 },
    });
    expect(again.body.error.code).toBe("PRIVILEGED_TOTP_ALREADY_USED");

    expect((await change({ min_account_age_years: 12 })).body.error.code).toBe("PARAMETER_INVALID");
    expect((await change({ privacy_email: "nobody" })).body.error.code).toBe("PARAMETER_INVALID");
    expect((await change({ password_length: 4 })).body.error.code).toBe("PARAMETER_UNKNOWN");
    // Consent from 13 can't stay when accounts start at 16.
    expect((await change({ min_account_age_years: 16 })).body.error.code).toBe(
      "PARAMETER_CONFLICT",
    );
    expect(await valueOf("min_account_age_years")).toBe(13);
    expect(await valueOf("backup_erasure_days")).toBe(20);
  });

  it("keeps a planned change waiting, counts it in later checks, and can cancel it", async () => {
    const tomorrow = new Date(Date.now() + DAY_MS);
    const planned = await change({ tracking_consent_age_years: 16 }, tomorrow);
    expect(planned.status).toBe(201);
    expect(await valueOf("tracking_consent_age_years")).toBe(13);

    const { changeId } = planned.body as { changeId: string };
    const cancel = await send(
      "post",
      `/legal/parameters/changes/${changeId}/cancel`,
      officer.bearer,
    ).send({ totpCode: await freshCode() });
    expect(cancel.status).toBe(204);
    expect((await overview()).changes).toMatchObject([{ changeId, status: "canceled" }]);

    const applied = await change({ backup_erasure_days: 21 });
    const tooLate = await send(
      "post",
      `/legal/parameters/changes/${(applied.body as { changeId: string }).changeId}/cancel`,
      officer.bearer,
    ).send({ totpCode: await freshCode() });
    expect(tooLate.status).toBe(404);
  });

  it("pauses daily tracking for an athlete below a raised consent age, and keeps the data", async () => {
    const athlete = await signInNewAthlete(app, "young", { dateOfBirth: bornYearsAgo(14) });
    const today = new Date().toISOString().slice(0, 10);
    const journal = (method: "get" | "put" | "delete", path = `/${today}`) =>
      send(method, `/journal${path}`, athlete.bearer);
    const entry = { mood: 3, stress: 2, sleepQuality: 4 };
    expect((await consent(athlete)).status).toBeLessThan(300);
    expect((await journal("put").send(entry)).status).toBeLessThan(300);

    expect((await change({ tracking_consent_age_years: 16 })).status).toBe(201);

    expect((await journal("put").send(entry)).status).toBe(403);
    const status = await send("get", "/consent/daily-tracking", athlete.bearer);
    expect(status.body.consent).toMatchObject({
      given: true,
      eligible: false,
      minimumAgeYears: 16,
    });
    const list = await journal("get", `?from=${today}&to=${today}`);
    expect(list.status).toBe(200);
    expect(JSON.stringify(list.body)).toContain(today);
    expect((await journal("delete")).status).toBeLessThan(300);
  });

  it("pauses an account below a raised minimum age, except for reading, deleting and safety", async () => {
    const young = await signInNewAthlete(app, "young", { dateOfBirth: bornYearsAgo(14) });
    const adult = await signInNewAthlete(app, "adult");
    const plan = (athlete: SignedInAthlete) =>
      send("post", "/plans", athlete.bearer).send({ name: "Base block" });
    const created = await plan(young);
    expect(created.status).toBe(201);

    const raised = await change({ min_account_age_years: 16, tracking_consent_age_years: 16 });
    expect(raised.status).toBe(201);

    const refused = await plan(young);
    expect(refused.status).toBe(403);
    expect(refused.body.error.code).toBe("E.USER.BELOW_MINIMUM_AGE");
    expect((await plan(adult)).status).toBe(201);
    expect((await send("get", "/plans", young.bearer)).status).toBe(200);
    const exported = await send("get", "/users/me/export", young.bearer)
      .buffer(true)
      .parse((res, done) => {
        let text = "";
        res.on("data", (chunk: Buffer) => (text += chunk.toString()));
        res.on("end", () => done(null, text));
      });
    expect([exported.status, String(exported.body).includes(young.userId)]).toEqual([200, true]);
    const status = (bearer: string) => send("get", "/auth/legal-documents/status", bearer);
    expect((await status(young.bearer)).body.pausedUntilAgeYears).toBe(16);
    expect((await status(adult.bearer)).body.pausedUntilAgeYears).toBeNull();
    const deleted = await send("delete", `/plans/${created.body.id}`, young.bearer);
    expect(deleted.status).toBeLessThan(300);
    expect((await send("post", "/auth/logout", young.bearer)).status).toBeLessThan(300);
  });

  it("uses a changed period for the next clean-up", async () => {
    const created = new Date(Date.now() - 3 * DAY_MS);
    const athlete = await signInNewAthlete(app, "waiting");
    await db("users")
      .where({ id: athlete.userId })
      .update({ status: "pending_verification", created_at: created });
    expect(await purgeUnverifiedAccounts()).toBe(0);
    await change({ unverified_account_days: 2 });
    expect(await purgeUnverifiedAccounts()).toBe(1);
  });

  it("edits a passage inside a list, and puts the values in when it is published", async () => {
    const path = "section1.items.0";
    const read = async () => {
      const response = await send("get", "/legal/drafts/terms/en", officer.bearer);
      return response.body as LegalDraft;
    };
    const save = async (value: string) =>
      send("put", "/legal/drafts/terms/en", officer.bearer).send({
        path,
        value,
        revision: (await read()).revision,
      });
    expect(findNode((await read()).nodes, path)?.value).toContain("{{minAgeYears}}");

    expect((await save("You must be {{noSuchValue}}.")).body.error.code).toBe(
      "LEGAL_TEXT_UNKNOWN_VALUE",
    );
    expect((await save("Members are {{ minAgeYears }} or older.")).status).toBe(204);
    await change({ min_account_age_years: 16, tracking_consent_age_years: 16 });
    const published = await send("post", "/legal/publications/terms", officer.bearer).send({
      changeClass: "editorial",
      userAction: "none",
    });
    expect(published.status).toBe(201);

    const reader = async () =>
      (await request(app).get("/api/v1/legal/documents/terms?language=en")).body.content;
    const content = await reader();
    expect(content.section1.items[0]).toBe("Members are 16 or older.");
    expect(content.section1.items.length).toBeGreaterThan(1);
    expect(JSON.stringify(content)).not.toContain("{{");

    // The published text stays as it is; the page says that the draft now differs.
    const unpublished = async () =>
      (await send("get", "/legal/drafts", officer.bearer)).body.unpublishedChanges.terms;
    expect(await unpublished()).toBe(false);
    await change({ min_account_age_years: 15 });
    expect((await reader()).section1.items[0]).toBe("Members are 16 or older.");
    expect(await unpublished()).toBe(true);
  });
});
