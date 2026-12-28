const { test, expect } = require("@playwright/test");
const { AxeBuilder } = require("@axe-core/playwright");
const {
  preparePage,
  prepareFirstLoginState,
  createFirstLoginAccount,
  ensureSeededOnboardingComplete,
  ensureEssentialCookieConsent,
  ensureTrackingConsent,
  setAccountLanguage,
  waitForApp,
  seedNoddedPerformances,
  getCsrfToken,
  retryRateLimitedMutation,
} = require("./server-helpers.cjs");
const { assertNonTextContrast } = require("./non-text-contrast.cjs");
const {
  DAY_MS,
  at,
  createPlannedSession,
  dayKey,
  scheduleDays,
} = require("./schedule-helpers.cjs");

const APPLICATION_ORIGIN = new URL(process.env.PLAYWRIGHT_BASE_URL || "http://127.0.0.1:4173")
  .origin;

// Every page is scanned in both themes: the app follows the system colour scheme.
const THEMES = ["light", "dark"];
// Icons axe cannot judge (WCAG 1.4.11 non-text contrast), checked separately.
const NOD_ICON = ".home-feed-card__nod-icon";

// MVP step 2 pages (#114): a logged workout and a live one, seeded in beforeAll.
// One planned exercise with two sets, so the target and set rows render.
const STEP_TWO_EXERCISE = {
  exercises: [
    {
      order: 1,
      exercise_id: null,
      planned: { sets: 2, reps: 5, load: 60 },
      sets: [
        { order: 1, reps: 5, weight_kg: 60, rest_sec: 90 },
        { order: 2, reps: 5, weight_kg: 60, rest_sec: 90 },
      ],
    },
  ],
};
const STEP_TWO_HOUR = 9;
const STEP_TWO_DURATION_MIN = 30;
const stepTwoSessions = { completedId: null, liveId: null, shareToken: null };

// Insights panels show a loading or retry state while their progress requests are
// in flight or fail. A scan of the settled page only meets those states when the
// backend happens to be slow, so hold the real requests, or drop them as a lost
// connection would, to scan each state on purpose.
const PROGRESS_REQUESTS = "**/api/v1/progress/**";
const statusPanel = (kind) => `[data-component="status-panel"][data-kind="${kind}"]`;

/** Returns a release function; call it before the page closes. */
async function controlProgressRequests(page, mode) {
  if (!mode) {
    return async () => {};
  }
  let release;
  const released = new Promise((resolve) => {
    release = resolve;
  });
  await page.route(PROGRESS_REQUESTS, async (route) => {
    if (mode === "dropped") {
      await route.abort("internetdisconnected");
      return;
    }
    await released;
    await route.continue();
  });
  return async () => {
    release();
    // Held requests may resume after the page is gone; that is expected here.
    await page.unrouteAll({ behavior: "ignoreErrors" });
  };
}

async function patchSessionStatus(request, sessionId, status) {
  const csrfToken = await getCsrfToken(request, `axe session ${status}`);
  const response = await retryRateLimitedMutation(
    () =>
      request.patch(`${APPLICATION_ORIGIN}/api/v1/sessions/${sessionId}`, {
        data: { status },
        headers: { Origin: APPLICATION_ORIGIN, "X-CSRF-Token": csrfToken },
      }),
    `axe session ${status}`,
  );
  if (!response.ok()) {
    throw new Error(`Unable to set the axe session to ${status}: HTTP ${response.status()}`);
  }
}

/** A completed workout for /sessions/:id, a started one for /start/:id, and a low mood today. */
async function seedStepTwoSessions(page) {
  const { today } = scheduleDays();
  const completed = await createPlannedSession(page, {
    title: "Axe logged workout",
    plannedAt: at(new Date(today.getTime() - DAY_MS), STEP_TWO_HOUR, 0),
    durationMin: STEP_TWO_DURATION_MIN,
    extra: STEP_TWO_EXERCISE,
  });
  await patchSessionStatus(page.context().request, completed.id, "completed");
  const live = await createPlannedSession(page, {
    title: "Axe live workout",
    plannedAt: at(new Date(today.getTime() + DAY_MS), STEP_TWO_HOUR, 0),
    durationMin: STEP_TWO_DURATION_MIN,
    extra: STEP_TWO_EXERCISE,
  });
  await patchSessionStatus(page.context().request, live.id, "in_progress");
  await ensureTrackingConsent(page);
  const saved = await page
    .context()
    .request.put(`${APPLICATION_ORIGIN}/api/v1/journal/${dayKey(today)}`, {
      data: { mood: 1 },
      headers: {
        Origin: APPLICATION_ORIGIN,
        "X-CSRF-Token": await getCsrfToken(page.context().request, "axe journal"),
      },
    });
  expect(saved.ok(), "axe journal entry saved").toBe(true);
  const link = await page.context().request.post(`${APPLICATION_ORIGIN}/api/v1/share-links`, {
    data: { session_id: completed.id },
    headers: {
      Origin: APPLICATION_ORIGIN,
      "X-CSRF-Token": await getCsrfToken(page.context().request, "axe share link"),
    },
  });
  expect(link.status(), "axe share link created").toBe(201);
  stepTwoSessions.shareToken = (await link.json()).token;
  stepTwoSessions.completedId = completed.id;
  stepTwoSessions.liveId = live.id;
}

const accessibilityPages = [
  { name: "Login", path: "/login" },
  { name: "Register", path: "/register" },
  // The seeded feed puts both nod UIs on Home: the read-only mark on the
  // athlete's own performance and the nod action on another athlete's.
  {
    name: "Home",
    path: "/",
    requiresAuth: true,
    ready: [".home-feed-card__nod-mark " + NOD_ICON, "button " + NOD_ICON],
    nonTextContrast: NOD_ICON,
  },
  { name: "Calendar", path: "/calendar", requiresAuth: true },
  // A tinted day with its mark (US-25.4-AC02): the seeded low mood.
  {
    name: "Calendar marked by mood",
    path: "/calendar",
    requiresAuth: true,
    localStorage: { "fitvibe:calendar-marks": "mood" },
    ready: [".calendar-month__cell--warning .calendar-month__mark"],
  },
  {
    name: "Journal",
    path: "/journal",
    requiresAuth: true,
    // The late panels too: fasting, then the measurements.
    ready: [".training-panel:nth-child(3) .stack-list"],
  },
  { name: "Insights", path: "/insights", requiresAuth: true },
  {
    name: "Insights while loading",
    path: "/insights",
    requiresAuth: true,
    progressRequests: "held",
    ready: [statusPanel("loading")],
  },
  {
    name: "Insights after a failed load",
    path: "/insights",
    requiresAuth: true,
    progressRequests: "dropped",
    ready: [statusPanel("error")],
    absent: [statusPanel("loading")],
  },
  { name: "Library", path: "/library", requiresAuth: true },
  { name: "Dashboard", path: "/dashboard", requiresAuth: true },
  { name: "Badges", path: "/badges", requiresAuth: true, ready: ["h3"] },
  // An entry and a link, not the empty state: from the logged workout below.
  { name: "Points history", path: "/points", requiresAuth: true, ready: [".stack-list li"] },
  { name: "Social", path: "/social", requiresAuth: true, ready: [".stack-list input"] },
  {
    name: "Shared workout",
    path: () => `/shared#${stepTwoSessions.shareToken}`,
    requiresAuth: true,
    ready: ["h1:has-text('Axe logged workout')"],
  },
  { name: "Settings", path: "/settings", requiresAuth: true },
  // MVP step 2 (#114): manual log, a logged workout, and a workout in progress.
  { name: "Log", path: "/log", requiresAuth: true },
  {
    name: "Session details",
    path: () => `/sessions/${stepTwoSessions.completedId}`,
    requiresAuth: true,
    ready: ["h1:has-text('Axe logged workout')"],
  },
  {
    name: "Correct workout",
    path: () => `/sessions/${stepTwoSessions.completedId}/correct`,
    requiresAuth: true,
    ready: [".log-set input"],
  },
  {
    name: "Live workout",
    path: () => `/start/${stepTwoSessions.liveId}`,
    requiresAuth: true,
    ready: ["h1:has-text('Axe live workout')", "form.live-set"],
  },
];

const supportedLocales = ["en", "de", "es", "fr", "el"];
const cookieMessages = Object.fromEntries(
  supportedLocales.map((locale) => [
    locale,
    require(`../../../apps/frontend/src/i18n/locales/${locale}/cookie.json`),
  ]),
);

const localeMessages = Object.fromEntries(
  supportedLocales.map((locale) => [
    locale,
    require(`../../../apps/frontend/src/i18n/locales/${locale}/common.json`),
  ]),
);

const formatViolations = (violations) =>
  violations
    .map((violation) => {
      const nodes = violation.nodes
        .map((node) => node.target.filter(Boolean).join(" "))
        .filter(Boolean)
        .join(", ");
      return `${violation.id} (${violation.impact}) - ${violation.help}${
        nodes ? ` [${nodes}]` : ""
      }`;
    })
    .join("\n");

async function assertAccessible(page) {
  // Test the rendered state, not just the static route. No contrast exemptions or severity filtering.
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze();
  expect(results.violations, formatViolations(results.violations)).toEqual([]);
}

test.describe("Accessibility and localized UI acceptance", () => {
  // One account per suite, isolated browser contexts per test. Avoid parallel
  // setup bursts against production-equivalent registration/consent throttles.
  test.describe.configure({ mode: "serial" });
  let athleteAccount;
  test.beforeAll(async ({ browser }) => {
    const setupPage = await browser.newPage();
    try {
      athleteAccount = await createFirstLoginAccount(setupPage, {
        testId: "axe-suite-athlete",
        retry: 0,
        repeatEachIndex: 0,
      });
      await ensureSeededOnboardingComplete(setupPage);
      await ensureEssentialCookieConsent(setupPage);
      // A second registered athlete shares a performance and nods the suite
      // athlete's, so Home is scanned with real feed content. (The seeded
      // administrator cannot be used: administrators must enable 2FA.)
      const otherAthletePage = await browser.newPage();
      try {
        await createFirstLoginAccount(otherAthletePage, {
          testId: "axe-suite-other-athlete",
          retry: 0,
          repeatEachIndex: 0,
        });
        await ensureSeededOnboardingComplete(otherAthletePage);
        await ensureEssentialCookieConsent(otherAthletePage);
        await seedNoddedPerformances({
          athleteRequest: setupPage.context().request,
          otherAthleteRequest: otherAthletePage.context().request,
          label: "Axe feed",
        });
        await seedStepTwoSessions(setupPage);
      } finally {
        await otherAthletePage.close();
      }
    } finally {
      await setupPage.close();
    }
  });
  // The real consent API can require a full rate-limit recovery window.
  test.describe.configure({ timeout: 120_000 });
  for (const theme of THEMES) {
    test.describe(`${theme} theme`, () => {
      test.use({ colorScheme: theme });
      for (const scenario of accessibilityPages) {
        test(`has no WCAG A/AA violations on ${scenario.name}`, async ({ page }) => {
          await preparePage(page, {
            authenticated: Boolean(scenario.requiresAuth),
            account: athleteAccount,
          });
          const releaseProgressRequests = await controlProgressRequests(
            page,
            scenario.progressRequests,
          );
          await page.addInitScript((entries) => {
            for (const [key, value] of Object.entries(entries)) {
              window.localStorage.setItem(key, value);
            }
          }, scenario.localStorage ?? {});
          try {
            await page.goto(typeof scenario.path === "function" ? scenario.path() : scenario.path);
            await waitForApp(page);
            await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
            await page.locator("h1, h2, h3").first().waitFor({ state: "visible" });
            for (const selector of scenario.ready ?? []) {
              await expect(page.locator(selector).first()).toBeVisible();
            }
            for (const selector of scenario.absent ?? []) {
              await expect(page.locator(selector)).toHaveCount(0);
            }
            await assertAccessible(page);
            if (scenario.nonTextContrast) {
              await assertNonTextContrast(page, scenario.nonTextContrast);
            }
          } finally {
            await releaseProgressRequests();
          }
        });
      }
    });
  }

  for (const locale of supportedLocales) {
    test(`workout creator rest-time controls are accessible and translated: ${locale}`, async ({
      page,
    }, testInfo) => {
      const messages = localeMessages[locale];
      // Use a unique account per locale so fully-parallel shards cannot race on
      // the seeded administrator's persisted language preference.
      await prepareFirstLoginState(page, testInfo);
      await setAccountLanguage(page, locale);
      await ensureEssentialCookieConsent(page);
      await page.goto("/calendar");
      await waitForApp(page);

      await expect(page.locator("html")).toHaveAttribute("lang", locale);
      // The seeded account may display its real first-login 2FA invitation.
      // Dismiss it through the supported UI/API, before opening the workout editor.
      const onboarding = page.locator("[data-onboarding-2fa-stage]");
      await expect(onboarding).toHaveAttribute("data-onboarding-2fa-stage", /^(choice|done)$/);
      if ((await onboarding.getAttribute("data-onboarding-2fa-stage")) === "choice") {
        const invitation = page.getByRole("dialog", {
          name: messages.firstLogin2fa.title,
        });
        await expect(invitation).toBeVisible();
        const dismissal = page.waitForResponse(
          (response) =>
            new URL(response.url()).pathname === "/api/v1/auth/2fa/invitation/dismiss" &&
            response.request().method() === "POST",
        );
        await invitation
          .getByRole("button", {
            name: messages.firstLogin2fa.notNow,
            exact: true,
          })
          .click();
        expect((await dismissal).ok()).toBe(true);
        await expect(onboarding).toHaveAttribute("data-onboarding-2fa-stage", "done");
        await expect(invitation).toBeHidden();
      }
      // This scenario requires an unobstructed workout editor. Resolve actual
      // first-visit consent through the API-backed Reject All control rather
      // than hiding the dialog or bypassing its backend persistence.
      const cookieDialog = page.getByRole("dialog", {
        name: cookieMessages[locale].title,
      });
      if (await cookieDialog.isVisible()) {
        await cookieDialog
          .getByRole("button", {
            name: cookieMessages[locale].actions.rejectAll,
            exact: true,
          })
          .click();
        await expect(cookieDialog).toBeHidden();
      }
      const planButton = page.getByRole("button", {
        name: messages.calendarSurface.actions.plan,
        exact: true,
      });
      await planButton.click();

      const editor = page.getByRole("dialog", { name: messages.workoutEditor.title });
      await expect(editor).toBeVisible();
      const exerciseSelect = editor.getByRole("combobox", {
        name: messages.workoutEditor.fields.exercise,
        exact: true,
      });
      await expect.poll(async () => exerciseSelect.locator("option").count()).toBeGreaterThan(1);
      await exerciseSelect.selectOption({ index: 1 });
      await editor
        .getByRole("button", {
          name: messages.workoutEditor.actions.addExercise,
          exact: true,
        })
        .click();

      for (const [key, value] of [
        ["restSet", "60"],
        ["restExercise", "120"],
      ]) {
        const input = editor.getByRole("spinbutton", {
          name: messages.workoutEditor.fields[key],
          exact: true,
        });
        await expect(input).toBeVisible();
        await input.fill(value);
        await expect(input).toHaveValue(value);
      }

      await expect(page.locator("html")).toHaveAttribute("lang", locale);
      await assertAccessible(page);
    });
  }
});
