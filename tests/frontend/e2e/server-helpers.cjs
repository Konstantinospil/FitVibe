const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const AUTH_FLAG_KEY = "fitvibe:auth";
const AUTH_HINT_INITIALIZED_KEY = "fitvibe:e2e:auth-hint-initialized";
const CONSENT_STATUS_RECOVERY_WINDOW_MS = 75_000;
const APPLICATION_BASE_URL = process.env.PLAYWRIGHT_BASE_URL || "http://127.0.0.1:4173";
const APPLICATION_ORIGIN = new URL(APPLICATION_BASE_URL).origin;

const TEST_USER = {
  id: "11111111-1111-4111-8111-111111111111",
  email: "admin@fitvibe.local",
  password: process.env.ADMIN_PASSWORD || "admin",
  username: "admin",
  role: "admin",
};

async function installBrowserState(page, { authenticated = false } = {}) {
  // Test ownership: #557. An init script survives navigation. Seed the UI
  // hint once per tab, never overwrite a subsequent real login or logout.
  // HttpOnly session cookies are established/validated independently below.
  await page.addInitScript(
    ({ storageKey, initializedKey, authenticated }) => {
      if (window.sessionStorage.getItem(initializedKey) === "1") return;
      if (authenticated) {
        window.sessionStorage.setItem(storageKey, "1");
      } else {
        window.sessionStorage.removeItem(storageKey);
      }
      window.sessionStorage.setItem(initializedKey, "1");
    },
    {
      storageKey: AUTH_FLAG_KEY,
      initializedKey: AUTH_HINT_INITIALIZED_KEY,
      authenticated,
    },
  );
}

async function getCsrfToken(request, label) {
  const response = await request.get(`${APPLICATION_ORIGIN}/api/v1/csrf-token`);
  if (!response.ok()) {
    throw new Error(`Unable to acquire ${label} CSRF token: HTTP ${response.status()}`);
  }
  const { csrfToken } = await response.json();
  if (!csrfToken) {
    throw new Error(`Unable to acquire ${label} CSRF token: response omitted csrfToken`);
  }
  return csrfToken;
}

async function createSeededSession(page, account = TEST_USER) {
  const request = page.context().request;
  const csrfToken = await getCsrfToken(request, "E2E session");

  const loginResponse = await retryRateLimitedMutation(
    () =>
      request.post(`${APPLICATION_ORIGIN}/api/v1/auth/login`, {
        data: { email: account.email, password: account.password },
        headers: {
          Origin: APPLICATION_ORIGIN,
          "X-CSRF-Token": csrfToken,
        },
      }),
    "E2E login",
  );
  if (!loginResponse.ok()) {
    throw new Error(`Unable to create seeded E2E session: HTTP ${loginResponse.status()}`);
  }

  const loginBody = await loginResponse.json();
  if (loginBody.requires2FA !== false) {
    throw new Error("Seeded E2E user unexpectedly requires 2FA");
  }

  const sessionCheck = await request.get(`${APPLICATION_ORIGIN}/api/v1/users/me`);
  if (!sessionCheck.ok()) {
    throw new Error(`Seeded E2E session did not persist: HTTP ${sessionCheck.status()}`);
  }
  const user = await sessionCheck.json();
  if (user.primaryEmail !== account.email && (!account.id || user.id !== account.id)) {
    throw new Error("E2E session resolved to an unexpected account");
  }
}

async function ensureSeededSession(page, account = TEST_USER) {
  // Test ownership: #557. Ordinary read-only tests restore a real, verified
  // session established by their Playwright worker, without repeatedly
  // consuming the auth_login per-IP quota. Cookie jars remain test-scoped.
  if (!account.sessionCookies) {
    await createSeededSession(page, account);
    return;
  }
  await page.context().addCookies(account.sessionCookies);
  const response = await page.context().request.get(`${APPLICATION_ORIGIN}/api/v1/users/me`);
  if (!response.ok()) {
    throw new Error(`E2E cached athlete session is inactive: HTTP ${response.status()}`);
  }
  const user = await response.json();
  if (user.primaryEmail !== account.email || account.role !== "athlete") {
    throw new Error("E2E cached session does not belong to the expected athlete");
  }
}

// Only consent status is retried: it is an idempotent read shared by many real
// browser journeys on the CI runner's loopback IP. Respect the server's
// Retry-After rather than bypassing its abuse control or mocking consent.
async function retryRateLimitedMutation(operation, label) {
  const deadline = Date.now() + 90_000;
  for (;;) {
    const response = await operation();
    if (response.status() !== 429) {
      return response;
    }
    const retryAfter = Number(response.headers()["retry-after"]);
    if (!Number.isFinite(retryAfter) || retryAfter < 0) {
      throw new Error(`${label} rate-limited without valid Retry-After`);
    }
    const delay = Math.max(1000, Math.ceil(retryAfter * 1000));
    if (Date.now() + delay > deadline) {
      throw new Error(`${label} remained rate-limited beyond recovery deadline`);
    }
    await new Promise((resolve) => setTimeout(resolve, delay));
  }
}

async function getConsentStatusWithRateLimitBackoff(request, url, onRateLimited, headers) {
  const deadline = Date.now() + CONSENT_STATUS_RECOVERY_WINDOW_MS;
  for (;;) {
    const response = await request.get(url, { headers });
    if (response.status() !== 429) return response;

    const retryAfter = Number(response.headers()["retry-after"]);
    if (!Number.isFinite(retryAfter) || retryAfter < 0) {
      throw new Error("Consent status was rate-limited without a valid Retry-After");
    }
    onRateLimited?.();
    const delay = Math.max(1000, Math.ceil(retryAfter * 1000));
    if (Date.now() + delay > deadline) {
      throw new Error("Consent status remained rate-limited beyond the E2E recovery deadline");
    }
    await new Promise((resolve) => setTimeout(resolve, delay));
  }
}

async function ensureEssentialCookieConsent(page) {
  const request = page.context().request;
  const statusUrl = `${APPLICATION_ORIGIN}/api/v1/consent/cookie-status`;
  const previous = await getConsentStatusWithRateLimitBackoff(request, statusUrl);
  if (!previous.ok()) {
    throw new Error(`Unable to retrieve E2E consent status: HTTP ${previous.status()}`);
  }
  const previousBody = await previous.json();
  if (!previousBody.data?.hasConsent) {
    const csrfToken = await getCsrfToken(request, "E2E consent");
    const response = await retryRateLimitedMutation(
      () =>
        request.post(`${APPLICATION_ORIGIN}/api/v1/consent/cookie-preferences`, {
          data: {
            essential: true,
            preferences: false,
            analytics: false,
            marketing: false,
            source: "banner",
          },
          headers: { Origin: APPLICATION_ORIGIN, "X-CSRF-Token": csrfToken },
        }),
      "E2E consent persistence",
    );
    if (!response.ok()) {
      throw new Error(`Unable to persist E2E consent: HTTP ${response.status()}`);
    }
  }

  const saved = await getConsentStatusWithRateLimitBackoff(request, statusUrl);
  if (!saved.ok()) {
    throw new Error(`Unable to verify E2E consent: HTTP ${saved.status()}`);
  }
  const result = (await saved.json()).data;
  if (
    !result?.hasConsent ||
    result.consent?.essential !== true ||
    result.consent?.preferences !== false ||
    result.consent?.analytics !== false ||
    result.consent?.marketing !== false
  ) {
    throw new Error("E2E browser consent was not persisted as essential-only");
  }

  const consentCookies = (await page.context().cookies(statusUrl)).filter(
    (cookie) => cookie.name === "fitvibe_consent_client",
  );
  if (consentCookies.length !== 1) {
    throw new Error("E2E consent API did not issue exactly one browser identity cookie");
  }
}

// Shared checkpoint for ordinary authenticated E2E journeys. A registration or
// login can rotate the consent browser identity after initial preparation.
// Persist essential-only consent through the real API, then reload so the
// rendered application observes that exact persisted browser identity.
// Consent-specific tests intentionally do not call this helper.
async function ensureAuthenticatedBrowserConsent(page) {
  const { expect } = require("@playwright/test");
  await ensureEssentialCookieConsent(page);
  await page.reload();
  await waitForApp(page);
  await expect(page.locator(".cookie-consent-backdrop")).toBeHidden();
}

// Resolve the real first-login invitation when a test exercises a different
// journey. Never bypass the modal using forced clicks or synthetic status.
const SUPPORTED_LOCALES = ["en", "de", "es", "fr", "el"];

function normalizeLocale(locale) {
  const normalized = String(locale || "en")
    .slice(0, 2)
    .toLowerCase();
  return SUPPORTED_LOCALES.includes(normalized) ? normalized : "en";
}

function localeMessages(locale) {
  const normalized = normalizeLocale(locale);
  return {
    common: require(`../../../apps/frontend/src/i18n/locales/${normalized}/common.json`),
    // The dialog has the text that the database of the tests starts with.
    cookie: require("../../../apps/backend/src/db/fixtures/legal-texts/cookie.json")[normalized],
  };
}

async function currentLocale(page) {
  return normalizeLocale(await page.locator("html").getAttribute("lang"));
}

async function getFirstLoginTwoFactorDialog(page) {
  const { common } = localeMessages(await currentLocale(page));
  return page.getByRole("dialog", { name: common.firstLogin2fa.title });
}

async function getCookieConsentDialog(page) {
  const { cookie } = localeMessages(await currentLocale(page));
  return page.getByRole("dialog", { name: cookie.title });
}

// Resolve the real first-login invitation when a test exercises a different
// journey. Never bypass the modal using forced clicks or synthetic status.
async function dismissFirstLoginTwoFactorInvitation(page) {
  const { expect } = require("@playwright/test");
  const { common } = localeMessages(await currentLocale(page));
  const dialog = page.getByRole("dialog", { name: common.firstLogin2fa.title });
  await expect(dialog).toBeVisible();
  const responsePromise = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname === "/api/v1/auth/2fa/invitation/dismiss" &&
      response.request().method() === "POST",
  );
  await dialog.getByRole("button", { name: common.firstLogin2fa.notNow, exact: true }).click();
  const response = await responsePromise;
  expect(response.ok()).toBeTruthy();
  await expect(dialog).toHaveCount(0);
  const status = await page
    .context()
    .request.get(new URL("/api/v1/auth/2fa/status", page.url()).toString());
  expect(status.ok()).toBeTruthy();
  expect(await status.json()).toMatchObject({ invitationDismissed: true });
}

// Test ownership: #557, shared E2E onboarding fixture. Verify persistent
// server state rather than hiding the first-login dialog or forcing clicks.
async function ensureSeededOnboardingComplete(page) {
  const request = page.context().request;
  const statusUrl = `${APPLICATION_ORIGIN}/api/v1/auth/2fa/status`;
  let response = await request.get(statusUrl);
  if (!response.ok()) {
    throw new Error(`E2E 2FA status failed: HTTP ${response.status()}`);
  }
  const status = await response.json();
  if (status.enabled || status.invitationDismissed) return;

  const csrf = await request.get(`${APPLICATION_ORIGIN}/api/v1/csrf-token`);
  if (!csrf.ok()) throw new Error(`E2E onboarding CSRF failed: HTTP ${csrf.status()}`);
  const { csrfToken } = await csrf.json();
  response = await request.post(`${APPLICATION_ORIGIN}/api/v1/auth/2fa/invitation/dismiss`, {
    headers: { Origin: APPLICATION_ORIGIN, "X-CSRF-Token": csrfToken },
  });
  if (!response.ok()) throw new Error(`E2E 2FA dismissal failed: HTTP ${response.status()}`);
  const verified = await request.get(statusUrl);
  if (!verified.ok() || !(await verified.json()).invitationDismissed) {
    throw new Error("E2E 2FA invitation dismissal was not persisted");
  }
}

function fixtureAccountId(testInfo) {
  const runIdentity = process.env.GITHUB_RUN_ID || process.env.CI_NODE_INDEX || String(process.pid);
  return crypto
    .createHash("sha256")
    .update(`${runIdentity}:${testInfo.testId}:${testInfo.retry}:${testInfo.repeatEachIndex}`)
    .digest("hex")
    .slice(0, 16);
}

async function assertConsentRequired(page) {
  const response = await getConsentStatusWithRateLimitBackoff(
    page.context().request,
    `${APPLICATION_ORIGIN}/api/v1/consent/cookie-status`,
  );
  if (!response.ok()) {
    throw new Error(`Unable to verify consent-required state: HTTP ${response.status()}`);
  }
  const result = (await response.json()).data;
  if (result?.hasConsent) {
    throw new Error("Expected a consent-required browser state, but consent is already persisted");
  }
}

async function getAccountLanguage(page) {
  const response = await page
    .context()
    .request.get(`${APPLICATION_ORIGIN}/api/v1/users/me/preferences`);
  if (!response.ok()) {
    throw new Error(`Unable to read account language: HTTP ${response.status()}`);
  }
  const { language } = await response.json();
  if (!SUPPORTED_LOCALES.includes(language)) {
    throw new Error("Account has an unsupported persisted language");
  }
  return language;
}

async function setAccountLanguage(page, locale) {
  const language = normalizeLocale(locale);
  const request = page.context().request;
  const csrfToken = await getCsrfToken(request, "account language");
  const response = await request.patch(`${APPLICATION_ORIGIN}/api/v1/users/me/preferences`, {
    data: { language },
    headers: { Origin: APPLICATION_ORIGIN, "X-CSRF-Token": csrfToken },
  });
  if (!response.ok()) {
    throw new Error(`Unable to persist account language: HTTP ${response.status()}`);
  }
  // The answer holds the stored preferences. A second read would share its rate limit
  // with every page load, which the localization inventory comes close to.
  if ((await response.json()).language !== language) {
    throw new Error("Account language did not persist");
  }
  return language;
}

/**
 * Email-first registration (ADR-039): the continue link reaches only the
 * mailbox. The E2E backend runs with EMAIL_CAPTURE_ENABLED=true, so tests read
 * that mailbox through the non-production dev route, like a user reads email.
 */
async function readRegistrationLinkToken(request, email, { notBefore = 0 } = {}) {
  const deadline = Date.now() + 15_000;
  for (;;) {
    const response = await request.get(
      `${APPLICATION_ORIGIN}/api/v1/dev/mail?to=${encodeURIComponent(email)}`,
    );
    if (response.status() === 404) {
      throw new Error(
        "Test mailbox unavailable: start the backend with EMAIL_CAPTURE_ENABLED=true",
      );
    }
    if (response.ok()) {
      const { messages } = await response.json();
      for (const message of messages) {
        const match = /\/register\/complete\?token=([A-Za-z0-9_-]+)/.exec(message.text || "");
        if (match && Date.parse(message.capturedAt) >= notBefore) {
          return match[1];
        }
      }
    }
    if (Date.now() > deadline) {
      throw new Error(`No registration link arrived for ${email}`);
    }
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
}

// A date of birth that makes a fixture athlete an adult (FR-017).
const E2E_ADULT_DATE_OF_BIRTH = "1990-01-01";

async function registerAccountViaEmail(request, account) {
  const requestedAt = Date.now() - 1000;
  const startCsrf = await getCsrfToken(request, "registration start");
  const start = await retryRateLimitedMutation(
    () =>
      request.post(`${APPLICATION_ORIGIN}/api/v1/auth/register`, {
        data: { email: account.email, locale: "en" },
        headers: { Origin: APPLICATION_ORIGIN, "X-CSRF-Token": startCsrf },
      }),
    "E2E registration start",
  );
  if (start.status() !== 202) {
    throw new Error(`Unable to start fixture registration: HTTP ${start.status()}`);
  }

  const token = await readRegistrationLinkToken(request, account.email, { notBefore: requestedAt });
  const completeCsrf = await getCsrfToken(request, "registration completion");
  const completion = await retryRateLimitedMutation(
    () =>
      request.post(`${APPLICATION_ORIGIN}/api/v1/auth/register/complete`, {
        data: {
          token,
          username: account.username,
          password: account.password,
          terms_accepted: true,
          // The registration form requires a date of birth; an adult one lets
          // fixture athletes share and comment (FR-017, ADR-054 §8).
          profile: { date_of_birth: account.dateOfBirth ?? E2E_ADULT_DATE_OF_BIRTH },
        },
        headers: { Origin: APPLICATION_ORIGIN, "X-CSRF-Token": completeCsrf },
      }),
    "E2E registration completion",
  );
  if (completion.status() !== 201) {
    throw new Error(`Unable to complete fixture registration: HTTP ${completion.status()}`);
  }
  return (await completion.json()).user;
}

/** Registers and signs in a new athlete: an adult, unless a date of birth is given. */
async function createFirstLoginAccount(page, testInfo, { dateOfBirth } = {}) {
  const id = fixtureAccountId(testInfo);
  const account = {
    email: `onboarding.${id}@fitvibe.test`,
    username: `onboarding-${id}`,
    password: "FixtureSecure123!",
    role: "athlete",
    dateOfBirth,
  };
  const request = page.context().request;
  await registerAccountViaEmail(request, account);

  const loginCsrf = await getCsrfToken(request, "first-login session");
  const login = await retryRateLimitedMutation(
    () =>
      request.post(`${APPLICATION_ORIGIN}/api/v1/auth/login`, {
        data: { email: account.email, password: account.password },
        headers: { Origin: APPLICATION_ORIGIN, "X-CSRF-Token": loginCsrf },
      }),
    "E2E first-login session",
  );
  if (!login.ok()) {
    throw new Error(`Unable to login first-login fixture account: HTTP ${login.status()}`);
  }
  const loginBody = await login.json();
  if (loginBody.requires2FA !== false) {
    throw new Error("Fresh first-login fixture unexpectedly requires 2FA");
  }

  await installBrowserState(page, { authenticated: true });

  const me = await request.get(`${APPLICATION_ORIGIN}/api/v1/users/me`);
  if (!me.ok() || (await me.json()).primaryEmail !== account.email) {
    throw new Error("First-login fixture authenticated session did not persist");
  }
  const status = await request.get(`${APPLICATION_ORIGIN}/api/v1/auth/2fa/status`);
  if (!status.ok()) {
    throw new Error(`Unable to verify first-login 2FA state: HTTP ${status.status()}`);
  }
  const statusBody = await status.json();
  if (statusBody.enabled || statusBody.invitationDismissed) {
    throw new Error("Fresh first-login fixture is not in the expected pending invitation state");
  }

  return account;
}

async function prepareFullyOnboardedPage(page, account) {
  if (!account || account.role !== "athlete") {
    throw new Error("Fully onboarded E2E fixture requires a registered athlete account");
  }
  await preparePage(page, { authenticated: true, consent: true, account });
  return account;
}

async function prepareConsentRequiredPage(page, account) {
  if (!account || account.role !== "athlete") {
    throw new Error("Consent-required E2E fixture requires a registered athlete account");
  }
  await page.context().clearCookies();
  await installBrowserState(page, { authenticated: true });
  await assertConsentRequired(page);
  // A consent-required fixture needs a fresh browser identity. Never restore
  // the worker's consent cookie together with its authenticated session.
  await ensureSeededSession(page, {
    email: account.email,
    password: account.password,
    role: account.role,
  });
  await ensureSeededOnboardingComplete(page);
}

async function prepareFirstLoginState(page, testInfo) {
  await page.context().clearCookies();
  await assertConsentRequired(page);
  const account = await createFirstLoginAccount(page, testInfo);
  return account;
}

async function preparePage(
  page,
  { authenticated = false, consent = true, account = TEST_USER } = {},
) {
  await installBrowserState(page, { authenticated });
  if (authenticated) {
    await ensureSeededSession(page, account);
    await ensureSeededOnboardingComplete(page);
  }
  // Resolve consent after restoring the real session: the session may replace
  // the browser identity cookie, so pre-login consent is not authoritative.
  if (consent) {
    await ensureEssentialCookieConsent(page);
  }
}

// Feed fixtures: Home's news feed shows completed public sessions (ADR-053), and a
// nod must come from another athlete (self-nods are rejected with E.FEED.SELF_NOD).
// Logged in the past, because a completed session cannot be logged in the future.
const FEED_FIXTURE_LOGGED_AGO_MS = 60 * 60 * 1000;
const FEED_FIXTURE_LOOKUP_LIMIT = 100;

async function logPublicPerformance(request, title) {
  const csrfToken = await getCsrfToken(request, "feed fixture session");
  const response = await retryRateLimitedMutation(
    () =>
      request.post(`${APPLICATION_ORIGIN}/api/v1/sessions`, {
        data: {
          status: "completed",
          visibility: "public",
          title,
          planned_at: new Date(Date.now() - FEED_FIXTURE_LOGGED_AGO_MS).toISOString(),
        },
        headers: { Origin: APPLICATION_ORIGIN, "X-CSRF-Token": csrfToken },
      }),
    "E2E feed fixture session",
  );
  if (response.status() !== 201) {
    throw new Error(`Unable to log a public feed fixture session: HTTP ${response.status()}`);
  }
  return (await response.json()).id;
}

async function findOwnFeedItemId(request, sessionId) {
  const response = await request.get(`${APPLICATION_ORIGIN}/api/v1/feed`, {
    params: { scope: "me", limit: FEED_FIXTURE_LOOKUP_LIMIT },
  });
  if (!response.ok()) {
    throw new Error(`Unable to read the fixture athlete's feed: HTTP ${response.status()}`);
  }
  const { items } = await response.json();
  const item = items.find((entry) => entry.session?.id === sessionId);
  if (!item) {
    throw new Error("The public fixture session was not published to the feed");
  }
  return item.feedItemId;
}

async function nodFeedItem(request, feedItemId) {
  const csrfToken = await getCsrfToken(request, "feed fixture nod");
  const response = await retryRateLimitedMutation(
    () =>
      request.post(`${APPLICATION_ORIGIN}/api/v1/feed/item/${feedItemId}/nod`, {
        headers: { Origin: APPLICATION_ORIGIN, "X-CSRF-Token": csrfToken },
      }),
    "E2E feed fixture nod",
  );
  if (!response.ok()) {
    throw new Error(`Unable to nod the feed fixture performance: HTTP ${response.status()}`);
  }
}

/**
 * Puts both kinds of nod UI on the athlete's Home feed: their own shared
 * performance with a nod from another athlete (read-only count and nod mark),
 * and the other athlete's performance (the nod action).
 */
async function seedNoddedPerformances({ athleteRequest, otherAthleteRequest, label }) {
  const athleteSessionId = await logPublicPerformance(athleteRequest, `${label} own`);
  const otherSessionId = await logPublicPerformance(otherAthleteRequest, `${label} other`);
  const athleteFeedItemId = await findOwnFeedItemId(athleteRequest, athleteSessionId);
  await nodFeedItem(otherAthleteRequest, athleteFeedItemId);
  return { athleteSessionId, otherSessionId, athleteFeedItemId };
}

function trackRequests(page, predicate) {
  const requests = [];
  const handler = (request) => {
    if (predicate(request)) requests.push(request);
  };
  page.on("request", handler);
  return { requests, stop: () => page.off("request", handler) };
}

async function waitForApp(page) {
  await page.locator("#login-shell").waitFor({ state: "detached", timeout: 15_000 });
}

const emailInput = (page) => page.locator("form input[name='email']");
const passwordInput = (page) => page.locator("form input[name='password']");
const confirmPasswordInput = (page) => page.locator("form input[name='confirmPassword']");
const displayNameInput = (page) => page.locator("form input[name='name']");

// Describes the topmost element at a viewport point without user data:
// tag, data-component/data-slot, role and class names only.
async function describeElementAtPoint(page, { x, y }) {
  return page
    .evaluate(
      ({ px, py }) => {
        const el = document.elementFromPoint(px, py);
        if (!el) return "none";
        const parts = [el.tagName.toLowerCase()];
        for (const attr of ["data-component", "data-slot", "role"]) {
          const value = el.getAttribute(attr);
          if (value) parts.push(`[${attr}=${value}]`);
        }
        if (typeof el.className === "string" && el.className.trim()) {
          parts.push(`.${el.className.trim().split(/\s+/).slice(0, 3).join(".")}`);
        }
        const owner = el.closest("[data-component], [role=dialog], .cookie-consent-backdrop");
        if (owner && owner !== el) {
          parts.push(
            ` in ${owner.tagName.toLowerCase()}${owner.className ? `.${String(owner.className).split(/\s+/)[0]}` : ""}`,
          );
        }
        return parts.join("");
      },
      { px: x, py: y },
    )
    .catch((error) => `unavailable (${error.message})`);
}

async function acceptRegisterLegal(page) {
  const controls = page.locator("form [data-component='checkbox']");
  const checkboxes = page.getByRole("checkbox");

  for (let index = 0; index < 2; index += 1) {
    const visibleBox = controls.nth(index).locator("[data-slot='checkbox-box']");
    await visibleBox.scrollIntoViewIfNeeded();

    const bounds = await visibleBox.boundingBox();
    if (!bounds) {
      throw new Error(
        `Registration legal checkbox ${index + 1} visible hit target has no bounding box.`,
      );
    }

    const point = { x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2 };
    // Diagnostic only (#634): record what actually receives the click so an
    // intermittent failure distinguishes an overlay, a layout shift and a
    // non-toggling control. The assertion below is unchanged.
    const hitBefore = await describeElementAtPoint(page, point);
    await page.mouse.click(point.x, point.y);
    if (!(await checkboxes.nth(index).isChecked())) {
      const boundsAfter = await visibleBox.boundingBox();
      const hitAfter = await describeElementAtPoint(page, point);
      const cookieOverlayVisible = await page
        .locator(".cookie-consent-backdrop")
        .isVisible()
        .catch(() => "unknown");
      const round = (box) =>
        box ? [box.x, box.y, box.width, box.height].map(Math.round).join(",") : "none";
      throw new Error(
        `Registration legal checkbox ${index + 1} did not toggle through its visible checkbox hit target. ` +
          `Diagnostics: element at click point before=${hitBefore} after=${hitAfter}; ` +
          `box before=${round(bounds)} after=${round(boundsAfter)}; ` +
          `cookie overlay visible=${cookieOverlayVisible}.`,
      );
    }
  }
}

/** The version of the consent text the app shows, from the app's own config. */
function trackingConsentVersion() {
  const config = path.resolve(__dirname, "../../../apps/frontend/src/config/trainingSurfaces.ts");
  const match = /trackingConsentVersion: "([^"]+)"/.exec(fs.readFileSync(config, "utf8"));
  if (!match) {
    throw new Error("trackingConsentVersion not found in the app's training config");
  }
  return match[1];
}

/** Gives the signed-in athlete's consent to daily tracking, unless it is given (ADR-068). */
async function ensureTrackingConsent(page) {
  const request = page.context().request;
  const url = `${APPLICATION_ORIGIN}/api/v1/consent/daily-tracking`;
  const current = await request.get(url);
  if (current.ok() && (await current.json()).consent.given) {
    return;
  }
  const csrfToken = await getCsrfToken(request, "tracking consent");
  const response = await retryRateLimitedMutation(
    () =>
      request.post(url, {
        data: { version: trackingConsentVersion() },
        headers: { Origin: APPLICATION_ORIGIN, "X-CSRF-Token": csrfToken },
      }),
    "tracking consent",
  );
  if (!response.ok()) {
    throw new Error(`Unable to give the tracking consent: HTTP ${response.status()}`);
  }
}

module.exports = {
  APPLICATION_ORIGIN,
  AUTH_FLAG_KEY,
  CONSENT_STATUS_RECOVERY_WINDOW_MS,
  TEST_USER,
  getCsrfToken,
  retryRateLimitedMutation,
  preparePage,
  ensureEssentialCookieConsent,
  ensureTrackingConsent,
  ensureAuthenticatedBrowserConsent,
  ensureSeededOnboardingComplete,
  getConsentStatusWithRateLimitBackoff,
  trackRequests,
  waitForApp,
  emailInput,
  passwordInput,
  confirmPasswordInput,
  displayNameInput,
  acceptRegisterLegal,
  dismissFirstLoginTwoFactorInvitation,
  getFirstLoginTwoFactorDialog,
  getCookieConsentDialog,
  localeMessages,
  currentLocale,
  getAccountLanguage,
  setAccountLanguage,
  assertConsentRequired,
  createFirstLoginAccount,
  readRegistrationLinkToken,
  registerAccountViaEmail,
  prepareFullyOnboardedPage,
  prepareConsentRequiredPage,
  prepareFirstLoginState,
  seedNoddedPerformances,
};
