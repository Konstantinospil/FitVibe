/**
 * Publishing legal documents against PostgreSQL, and the whole path of a person around a
 * new version of the terms (US-19.1 to US-19.3, #277, #808 B3, ADR-078).
 */
import { authenticator } from "@otplib/preset-default";
import bcrypt from "bcryptjs";
import request, { type Response } from "supertest";
import { v4 as uuidv4 } from "uuid";
import app from "../../../apps/backend/src/app.js";
import { AUTH_SECURITY_POLICY } from "../../../apps/backend/src/config/security-policy.js";
import db from "../../../apps/backend/src/db/index.js";
import { seed as seedGenders } from "../../../apps/backend/src/db/seeds/002_genders.js";
import { seed as seedLegalPublications } from "../../../apps/backend/src/db/seeds/005_legal_publications.js";
import {
  createUser,
  findUserByEmail,
} from "../../../apps/backend/src/modules/auth/auth.repository.js";
import {
  getCurrentLegalDocument,
  listLegalPublications,
  publishLegalDocument,
} from "../../../apps/backend/src/modules/legal/legal.service.js";
import { describeWithTestDatabase } from "../../setup/db-availability.js";
import { registerThroughEmail } from "../../setup/emailed-links.js";
import {
  ensureFitnessLevelsSeeded,
  ensureRolesSeeded,
  ensureUsernameColumnExists,
  ensureWeightAttributeSeeded,
  truncateAll,
} from "../../setup/test-helpers.js";

const PASSWORD = "SecureP@ssw0rd123!";
const ATHLETE = { email: "legal@example.com", username: "legalathlete", password: PASSWORD };
/** Enough for the account that only publishes. */
const FAST_HASH_ROUNDS = 4;
const TITLE = { namespace: "terms", key_path: "terms.title", language: "en" };
const PASS_COOKIE = AUTH_SECURITY_POLICY.termsAcceptance.cookieName;

const cookiesOf = (response: Response) =>
  ((response.headers["set-cookie"] as unknown as string[] | undefined) ?? []).map(
    (cookie) => cookie.split(";")[0],
  );
const post = (path: string, body: object, cookies: string[] = []) =>
  request(app).post(`/api/v1/auth${path}`).set("Cookie", cookies).send(body);
const signIn = () => post("/login", { email: ATHLETE.email, password: PASSWORD });
const accept = (cookies: string[]) => post("/terms/accept", { terms_accepted: true }, cookies);

async function writeTitle(value: string): Promise<void> {
  await db("translations").where(TITLE).del();
  await db("translations").insert({ ...TITLE, value });
}

describeWithTestDatabase("Integration: legal publications", () => {
  let adminId: string;

  const publish = (changeClass: "editorial" | "material") =>
    publishLegalDocument(
      {
        documentType: "terms",
        changeClass,
        userAction: changeClass === "material" ? "accept" : "none",
      },
      adminId,
    );
  const removePublications = () =>
    db("legal_document_versions").where({ source: "backoffice" }).del();

  beforeAll(ensureUsernameColumnExists);

  beforeEach(async () => {
    await truncateAll();
    await removePublications();
    await seedLegalPublications(db);
    await seedGenders(db);
    await ensureRolesSeeded();
    await ensureWeightAttributeSeeded();
    await ensureFitnessLevelsSeeded();
    await writeTitle("Terms, first text");
    adminId = uuidv4();
    await createUser({
      id: adminId,
      username: "legaladmin",
      display_name: "Legal Admin",
      password_hash: await bcrypt.hash(PASSWORD, FAST_HASH_ROUNDS),
      primaryEmail: "legal-admin@example.com",
      emailVerified: true,
      role_code: "admin",
      locale: "en-US",
      preferred_lang: "en",
      status: "active",
      terms_accepted: true,
      terms_accepted_at: new Date().toISOString(),
      terms_version: "2024-06-01",
    });
  });

  afterAll(async () => {
    await truncateAll();
    await removePublications();
    await db("translations").where(TITLE).del();
  });

  it("keeps an earlier snapshot unchanged when the text is edited and published again", async () => {
    const first = await publish("material");
    const snapshots = () =>
      db("legal_document_snapshots").where({ version_id: first.id }).orderBy("language");
    const before = await snapshots();

    await writeTitle("Terms, second text");
    expect(await snapshots()).toEqual(before);
    // An edited draft is not published yet.
    expect((await getCurrentLegalDocument("terms", "en")).content?.title).toBe("Terms, first text");

    const second = await publish("editorial");
    expect(await snapshots()).toEqual(before);
    expect(before.map(({ language }) => language)).toEqual(["de", "el", "en", "es", "fr"]);

    expect(second.version).not.toBe(first.version);
    const current = await getCurrentLegalDocument("terms", "en");
    expect(current).toMatchObject({ version: second.version, changeClass: "editorial" });
    expect(current.content?.title).toBe("Terms, second text");

    const history = await listLegalPublications("terms");
    expect(history.map(({ version }) => version)).toEqual(
      expect.arrayContaining([first.version, second.version]),
    );
    const audits = await db("audit_log").where({
      actor_user_id: adminId,
      entity_type: "legal_document_version",
    });
    expect(audits).toHaveLength(2);
  });

  it("records the published version that a new account accepted", async () => {
    const published = await publish("material");

    expect((await registerThroughEmail(app, ATHLETE)).status).toBe(201);

    const athlete = await findUserByEmail(ATHLETE.email);
    const [acceptance] = await db("legal_document_acceptances").where({
      user_id: athlete?.id,
      version_id: published.id,
    });
    expect(acceptance.action).toBe("accept");
    expect(acceptance.accepted_at).toBeInstanceOf(Date);
  });

  it("asks nobody to accept again after an editorial change", async () => {
    await publish("material");
    await registerThroughEmail(app, ATHLETE);
    await publish("editorial");

    const signedIn = await signIn();
    expect(signedIn.status).toBe(200);
    expect((await post("/refresh", {}, cookiesOf(signedIn))).status).toBe(200);
    const status = await request(app)
      .get("/api/v1/auth/legal-documents/status")
      .set("Cookie", cookiesOf(signedIn));
    expect(status.body.terms).toMatchObject({ accepted: true, needsAcceptance: false });
  });

  it("takes a signed-in and a signed-out athlete through a new material version", async () => {
    await registerThroughEmail(app, ATHLETE);
    const earlier = cookiesOf(await signIn());
    await publish("material");

    // Neither a new sign-in nor the running session gets past the new terms.
    const refusedRefresh = await post("/refresh", {}, earlier);
    const refused = await signIn();
    for (const response of [refusedRefresh, refused]) {
      expect(response.status).toBe(403);
      expect(response.body.error.code).toBe("TERMS_VERSION_OUTDATED");
      expect(cookiesOf(response)).toEqual([expect.stringContaining(`${PASS_COOKIE}=`)]);
    }
    const [setCookie] = refused.headers["set-cookie"] as unknown as string[];
    expect(setCookie).toMatch(/HttpOnly/i);
    expect(setCookie).toContain("Path=/api/v1/auth/terms");
    const pass = cookiesOf(refused);
    expect(JSON.stringify(refused.body)).not.toContain(pass[0].split("=")[1]);

    // The pass opens nothing but the acceptance.
    const me = await request(app).get("/api/v1/users/me").set("Cookie", pass);
    expect(me.status).toBe(401);
    expect((await post("/terms/revoke", {}, pass)).status).toBe(401);

    // Only the newest pass works, and only once.
    expect((await accept(cookiesOf(refusedRefresh))).status).toBe(401);
    expect((await signIn()).status).toBe(403);
    const newest = cookiesOf(await signIn());
    const answers = await Promise.all([accept(newest), accept(newest)]);
    expect(answers.map(({ status }) => status).sort()).toEqual([200, 401]);

    expect((await signIn()).status).toBe(200);
    expect((await post("/refresh", {}, earlier)).status).toBe(200);
  });

  it("refuses an expired pass, a made-up one, and none at all", async () => {
    await registerThroughEmail(app, ATHLETE);
    await publish("material");
    const pass = cookiesOf(await signIn());
    await db("auth_tokens")
      .where({ token_type: "terms_acceptance" })
      .update({ expires_at: new Date(Date.now() - 1000) });

    for (const cookies of [pass, [`${PASS_COOKIE}=made-up`], []]) {
      expect((await accept(cookies)).status).toBe(401);
    }
    expect((await signIn()).status).toBe(403);
  });

  it("covers the path with two-factor sign-in: register, accept, 2FA, refresh, new version, accept, sign in", async () => {
    await registerThroughEmail(app, ATHLETE);
    const session = cookiesOf(await signIn());
    const setup = await request(app).get("/api/v1/auth/2fa/setup").set("Cookie", session);
    const secret = setup.body.secret as string;
    const enabled = await post("/2fa/enable", { code: authenticator.generate(secret) }, session);
    expect(enabled.status).toBe(200);

    const signInWithCode = async () => {
      // A code works once, so each sign-in uses a new one.
      await db("user_2fa_settings").update({ last_used_at: null });
      const first = await signIn();
      expect(first.body.requires2FA).toBe(true);
      return post("/login/verify-2fa", {
        pendingSessionId: first.body.pendingSessionId,
        code: authenticator.generate(secret),
      });
    };

    const signedIn = await signInWithCode();
    expect(signedIn.status).toBe(200);
    const refreshed = await post("/refresh", {}, cookiesOf(signedIn));
    expect(refreshed.status).toBe(200);

    const published = await publish("material");
    expect((await post("/refresh", {}, cookiesOf(refreshed))).status).toBe(403);
    const refused = await signInWithCode();
    expect(refused.status).toBe(403);
    expect((await accept(cookiesOf(refused))).status).toBe(200);
    expect((await signInWithCode()).status).toBe(200);

    const user = await findUserByEmail(ATHLETE.email);
    expect(user?.terms_version).toBe(published.version);
  });
});
