const { test: base, expect } = require("@playwright/test");
const { watchBrowser } = require("./browser-diagnostics.cjs");
const {
  prepareFullyOnboardedPage,
  prepareFirstLoginState,
  prepareConsentRequiredPage,
  createFirstLoginAccount,
  ensureSeededOnboardingComplete,
  ensureEssentialCookieConsent,
  getConsentStatusWithRateLimitBackoff,
  CONSENT_STATUS_RECOVERY_WINDOW_MS,
} = require("./server-helpers.cjs");

const test = base.extend({
  // Whose workouts a spec file shares. Sessions occupy time on their athlete's calendar,
  // so files that schedule at fixed hours today name an athlete of their own
  // (`test.use({ athleteGroup: "planner" })`, at the top of the file): Playwright then runs
  // them in a separate worker, away from specs that log workouts "now".
  athleteGroup: ["shared", { scope: "worker", option: true }],
  // Test ownership: #557. A registered athlete per Playwright worker and athlete group.
  // Reuse only its verified session cookies in test-isolated browser contexts.
  // Explicit registration, 2FA, logout, and revocation tests use separate flows.
  athleteAccount: [
    async ({ browser, athleteGroup }, use, workerInfo) => {
      const setupPage = await browser.newPage();
      try {
        const account = await createFirstLoginAccount(setupPage, {
          testId: `worker-athlete-${athleteGroup}-${workerInfo.parallelIndex}`,
          retry: workerInfo.workerIndex,
          repeatEachIndex: 0,
        });
        await ensureSeededOnboardingComplete(setupPage);
        await ensureEssentialCookieConsent(setupPage);
        const sessionCookies = await setupPage.context().cookies();
        await use({ ...account, sessionCookies });
      } finally {
        await setupPage.close();
      }
    },
    { scope: "worker" },
  ],
  page: async ({ page }, use, testInfo) => {
    const diagnostics = watchBrowser(page);
    // Keep the real backend policy active. Forward the browser's consent-status
    // request through the existing Retry-After-aware E2E helper instead of
    // returning synthetic consent or ignoring unexpected HTTP errors.
    let extendedForRateLimit = false;
    await page.route("**/api/v1/consent/cookie-status", async (route) => {
      if (route.request().method() !== "GET") {
        await route.continue();
        return;
      }
      const response = await getConsentStatusWithRateLimitBackoff(
        page.context().request,
        route.request().url(),
        () => {
          if (!extendedForRateLimit) {
            testInfo.setTimeout(testInfo.timeout + CONSENT_STATUS_RECOVERY_WINDOW_MS);
            extendedForRateLimit = true;
          }
        },
        // The answer holds the cookie dialog in the language of the app.
        { "Accept-Language": await route.request().headerValue("accept-language") },
      );
      await route.fulfill({ response });
    });
    try {
      await use(page);
    } finally {
      const record = diagnostics.snapshot();
      diagnostics.stop();
      // The consent handler above may still be waiting out a Retry-After. Without this it
      // would wake after the test, call a closed request context and fail the next test.
      await page.unrouteAll({ behavior: "ignoreErrors" });
      if (testInfo.status !== "passed" || Object.values(record).some((values) => values.length)) {
        await testInfo.attach("browser-diagnostics.json", {
          body: Buffer.from(JSON.stringify(record, null, 2)),
          contentType: "application/json",
        });
      }
      if (testInfo.status === "passed") {
        diagnostics.assertHealthy();
      }
    }
  },
  fullyOnboardedPage: async ({ page, athleteAccount }, use) => {
    await prepareFullyOnboardedPage(page, athleteAccount);
    await use(page);
  },
  firstLoginPage: async ({ page }, use, testInfo) => {
    const account = await prepareFirstLoginState(page, testInfo);
    await use({ page, account });
  },
  consentRequiredPage: async ({ page, athleteAccount }, use) => {
    await prepareConsentRequiredPage(page, athleteAccount);
    await use(page);
  },
});
module.exports = { test, expect };
