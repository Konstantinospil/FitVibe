/**
 * A legal officer publishes new terms in the Backoffice, and an athlete who is signed
 * out accepts them in the athlete app (US-19.1 to US-19.3, US-19.5, #808 B3, ADR-078).
 *
 * Every athlete in the database must accept the new terms afterwards. Run this only
 * against the disposable E2E database, after everything else.
 */
const { execFileSync } = require("node:child_process");
const crypto = require("node:crypto");
const { createRequire } = require("node:module");
const path = require("node:path");
const { test, expect } = require("@playwright/test");
const {
  APPLICATION_ORIGIN,
  emailInput,
  ensureEssentialCookieConsent,
  localeMessages,
  passwordInput,
  registerAccountViaEmail,
} = require("../../frontend/e2e/server-helpers.cjs");

const ROOT = path.resolve(__dirname, "../../..");
const BACKOFFICE_ORIGIN = process.env.PLAYWRIGHT_BACKOFFICE_URL || "http://127.0.0.1:4182";
const { authenticator } = createRequire(path.join(ROOT, "apps/backend/package.json"))(
  "@otplib/preset-default",
);
const auth = require("../../../apps/frontend/src/i18n/locales/en/auth.json");
const terms = auth.auth.termsReacceptance;
const backoffice = require("../../../apps/backoffice/src/i18n/en.json");

const id = crypto.randomBytes(4).toString("hex");
const CLAUSE = `Clause ${id}`;
const PASSWORD = `Real-Browser-${crypto.randomBytes(9).toString("hex")}!`;
const PUBLISHER = `publisher-${id}@fitvibe.test`;
const ATHLETE = {
  email: `reader-${id}@fitvibe.test`,
  username: `reader-${id}`,
  password: PASSWORD,
};

async function post(request, route, data) {
  const token = await request.get(`${BACKOFFICE_ORIGIN}/api/v1/csrf-token`);
  const response = await request.post(`${BACKOFFICE_ORIGIN}/api/v1/auth${route}`, {
    data,
    headers: { Origin: BACKOFFICE_ORIGIN, "X-CSRF-Token": (await token.json()).csrfToken },
  });
  expect(response.ok(), `${route}: HTTP ${response.status()}`).toBe(true);
  return response.json().catch(() => ({}));
}

/** Creates a legal officer with two-factor sign-in and returns an unused backup code. */
async function createPublisher(request) {
  execFileSync(
    "pnpm",
    ["--filter", "@fitvibe/backend", "exec", "tsx", "scripts/create-e2e-publisher.ts"],
    {
      cwd: ROOT,
      env: { ...process.env, E2E_PUBLISHER_EMAIL: PUBLISHER, E2E_PUBLISHER_PASSWORD: PASSWORD },
      stdio: "inherit",
    },
  );
  const credentials = { email: PUBLISHER, password: PASSWORD };
  await post(request, "/login", credentials);
  const setup = await request.get(`${BACKOFFICE_ORIGIN}/api/v1/auth/2fa/setup`);
  const { secret, backupCodes } = await setup.json();
  await post(request, "/2fa/enable", { code: authenticator.generate(secret) });
  await post(request, "/logout", {});
  return backupCodes[0];
}

async function signInAsPublisher(page, code) {
  await page.goto(`${BACKOFFICE_ORIGIN}/login`);
  await page.getByLabel(backoffice["login.email"]).fill(PUBLISHER);
  await page.getByLabel(backoffice["login.password"]).fill(PASSWORD);
  await page.getByRole("button", { name: backoffice["login.submit"], exact: true }).click();
  await page.getByLabel(backoffice["login.code"]).fill(code);
  await page.getByRole("button", { name: backoffice["login.verify"] }).click();
  await expect(page).not.toHaveURL(/\/login$/);
}

async function signInAsAthlete(page) {
  await page.goto(`${APPLICATION_ORIGIN}/login`);
  await emailInput(page).fill(ATHLETE.email);
  await passwordInput(page).fill(ATHLETE.password);
  await page.getByRole("button", { name: auth.auth.login.submit, exact: true }).click();
}

const homeLink = (page) =>
  page.getByRole("dialog", { name: localeMessages("en").common.firstLogin2fa.title });

/** Adds a paragraph to the terms and writes it in every language (ADR-086). */
async function addClause(page) {
  await page.goto(`${BACKOFFICE_ORIGIN}/legal?section=texts`);
  const label = (key, values = {}) =>
    backoffice[key].replace(/\{(\w+)\}/g, (found, name) => values[name] ?? found);
  const title = label("legal.part.title");
  await page.getByText(label("legal.arrange", { part: title }), { exact: true }).click();
  await page
    .getByRole("button", { name: `${label("legal.add.paragraph")}: ${title}`, exact: true })
    .click();
  const clause = page.getByLabel(label("legal.part.paragraph", { number: 1 }), { exact: true });
  await expect(clause).toBeFocused();
  for (const language of ["en", "de", "fr", "es", "el"]) {
    await page
      .getByRole("combobox", { name: label("legal.language"), exact: true })
      .selectOption(language);
    await expect(clause).toHaveAttribute("lang", language);
    await clause.fill(`${CLAUSE} ${language}`);
    const save = page.getByRole("button", { name: label("legal.saveDraft") });
    await save.click();
    await expect(save).toBeHidden();
    await expect(clause).toHaveValue(`${CLAUSE} ${language}`);
  }
}

test("new terms are published in the Backoffice and accepted in the athlete app", async ({
  browser,
}) => {
  const athlete = await browser.newContext({ locale: "en-US" });
  const app = await athlete.newPage();
  await registerAccountViaEmail(athlete.request, ATHLETE);
  await ensureEssentialCookieConsent(app);
  await signInAsAthlete(app);
  await expect(homeLink(app)).toBeVisible();
  await athlete.clearCookies();

  const admin = await browser.newContext({ locale: "en-US" });
  const backupCode = await createPublisher(admin.request);
  const page = await admin.newPage();
  await page.addInitScript(() => window.localStorage.setItem("fitvibe:language", "en"));
  await signInAsPublisher(page, backupCode);
  await addClause(page);
  await page.goto(`${BACKOFFICE_ORIGIN}/legal?section=publications`);
  const history = page.getByRole("table");
  await expect(history).toBeVisible();
  const before = await history.getByRole("row").count();
  await page.getByLabel(backoffice["legal.changeClass"]).selectOption("material");
  await page.getByRole("button", { name: backoffice["legal.publishSnapshot"] }).click();
  await expect(history.getByRole("row")).toHaveCount(before + 1);
  const newest = history.getByRole("row").nth(1);
  await expect(newest).toContainText(backoffice["legal.class.material"]);
  const version = await newest.getByRole("cell").nth(1).innerText();

  // The athlete is signed out, so the new terms stop the sign-in.
  await ensureEssentialCookieConsent(app);
  await app.goto(`${APPLICATION_ORIGIN}/terms`);
  await expect(app.getByText(`${CLAUSE} en`, { exact: true })).toBeVisible();
  await signInAsAthlete(app);
  await expect(app.getByRole("heading", { name: terms.title })).toBeVisible();
  await expect(app).toHaveURL(`${APPLICATION_ORIGIN}/terms-reacceptance`);
  await app.getByText(terms.acceptTerms).click();
  await app.getByRole("button", { name: terms.submit }).click();

  // Accepting signs nobody in; the next sign-in works.
  await expect(app.getByRole("heading", { name: terms.title })).toBeHidden();
  await expect(emailInput(app)).toBeVisible();
  await signInAsAthlete(app);
  await expect(homeLink(app)).toBeVisible();
  const status = await athlete.request.get(
    `${APPLICATION_ORIGIN}/api/v1/auth/legal-documents/status`,
  );
  expect((await status.json()).terms).toMatchObject({ accepted: true, acceptedVersion: version });

  await admin.close();
  await athlete.close();
});
