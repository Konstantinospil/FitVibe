// Test ownership: #808 (US-3.7-AC01, US-3.10-AC03, US-3.11-AC04).
// Share links, blocking, reported comments, badges and points history against the real
// backend, with a second registered athlete in a browser of their own.
const { test, expect } = require("./fixtures.cjs");
const {
  createFirstLoginAccount,
  emailInput,
  ensureEssentialCookieConsent,
  ensureSeededOnboardingComplete,
  passwordInput,
  preparePage,
  waitForApp,
} = require("./server-helpers.cjs");
const { createExercise, createPlannedSession, fetchSession } = require("./schedule-helpers.cjs");
const badges = require("../../../apps/frontend/src/i18n/locales/en/badges.json");
const social = require("../../../apps/frontend/src/i18n/locales/en/social.json");
const pointsHistory = require("../../../apps/frontend/src/i18n/locales/en/pointsHistory.json");
const {
  block,
  dashboard,
  feedWorkout,
  sessionDetail,
} = require("../../../apps/frontend/src/i18n/locales/en/common.json");

const HOUR_MS = 3_600_000;
const WIDTHS = [1280, 1024, 820, 390];
const COMMENT = "A comment to report";

test.use({ timezoneId: "UTC", athleteGroup: "social" });

const button = (scope, name) => scope.getByRole("button", { name, exact: true });
const startsWith = (template) => new RegExp(`^${template.split("{{")[0]}`);
const uniqueName = (label) => `${label} ${Date.now()}`;

/** A completed workout with one exercise, logged by the athlete signed in on `page`. */
async function logWorkout(page, title) {
  const exercise = await createExercise(page, uniqueName("Squat"));
  return createPlannedSession(page, {
    title,
    plannedAt: new Date(Date.now() - HOUR_MS),
    extra: {
      status: "completed",
      exercises: [
        {
          order: 1,
          exercise_id: exercise.id,
          sets: [{ order: 1, status: "completed", planned: { reps: 5 }, reps: 3 }],
        },
      ],
    },
  });
}

/** Another athlete, signed in on a page of their own. */
async function secondAthlete(browser, testInfo, name) {
  const page = await browser.newPage();
  const account = await createFirstLoginAccount(page, {
    testId: `social-${name}`,
    retry: testInfo.retry,
    repeatEachIndex: testInfo.repeatEachIndex,
  });
  await ensureSeededOnboardingComplete(page);
  await ensureEssentialCookieConsent(page);
  return { page, account };
}

async function expectNoSidewaysScroll(page) {
  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height: 900 });
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow, `at ${width} px`).toBe(0);
  }
}

test.describe("Social", () => {
  test.describe.configure({ timeout: 120_000 });

  test.beforeEach(async ({ page, athleteAccount }) => {
    await preparePage(page, { authenticated: true, account: athleteAccount });
  });

  test("a share link opens after signing in, and not once it is revoked", async ({
    page,
    browser,
  }, testInfo) => {
    const title = uniqueName("Linked");
    const { id } = await logWorkout(page, title);
    await page.goto(`/sessions/${id}`);
    await waitForApp(page);
    await button(page, social.link.create).click();
    const url = await page.getByLabel(social.link.address, { exact: true }).inputValue();
    expect(url).toMatch(/\/shared#[\w-]{32,}$/);
    expect((await fetchSession(page, id)).visibility).toBe("link");

    // Someone who isn't signed in sees the sign-in page and nothing of the workout.
    const { page: setup, account } = await secondAthlete(browser, testInfo, "reader");
    await setup.close();
    const reader = await browser.newPage();
    try {
      await ensureEssentialCookieConsent(reader);
      await reader.goto(url);
      await expect(reader).toHaveURL(/\/login$/);
      await expect(reader.getByText(title)).toHaveCount(0);
      await emailInput(reader).fill(account.email);
      await passwordInput(reader).fill(account.password);
      await reader.getByRole("button", { name: /sign in/i }).click();

      await expect(reader).toHaveURL(url);
      await expect(reader.getByRole("heading", { level: 1, name: title })).toBeVisible();
      await expect(reader.getByText(/Reps: 5/)).toBeVisible();
      await expect(reader.getByText(/Reps: 3/)).toHaveCount(0);
      await expectNoSidewaysScroll(reader);

      // The owner finds the link on the Social page and revokes it there.
      await page.goto("/dashboard");
      await waitForApp(page);
      await page.getByRole("link", { name: dashboard.socialLink }).click();
      await expect(page.getByRole("heading", { level: 1, name: social.title })).toBeVisible();
      const entry = page.getByRole("listitem").filter({ hasText: title });
      await expect(entry.getByLabel(social.link.address)).toHaveValue(url);
      await expectNoSidewaysScroll(page);
      await button(entry, social.link.revoke).click();
      await expect(entry).toHaveCount(0);
      expect((await fetchSession(page, id)).visibility).toBe("private");

      await reader.reload();
      await expect(reader.getByText(social.shared.notFound)).toBeVisible();
      await expect(reader.getByText(title)).toHaveCount(0);
    } finally {
      await reader.close();
    }
  });

  test("report a comment, block its athlete's workouts and take the block back", async ({
    page,
    browser,
    athleteAccount,
  }, testInfo) => {
    const title = uniqueName("Blockable");
    const { page: owner, account } = await secondAthlete(browser, testInfo, "owner");
    try {
      const { id } = await logWorkout(owner, title);
      await owner.goto(`/sessions/${id}`);
      await waitForApp(owner);
      await button(owner, sessionDetail.shareToFeed).click();
      await expect.poll(async () => (await fetchSession(owner, id)).visibility).toBe("public");
      const details = sessionDetail.details.replace("{{title}}", title);
      await owner.goto("/");
      await waitForApp(owner);
      // On one's own Home the workout is also among the recent ones.
      await button(owner, details).first().click();
      const own = owner.getByRole("dialog", { name: title });
      await own.getByLabel(feedWorkout.comments.add, { exact: true }).fill(COMMENT);
      await button(own, feedWorkout.comments.submit).click();
      await expect(own.getByText(COMMENT)).toBeVisible();

      await page.goto("/");
      await waitForApp(page);
      await button(page, details).click();
      const dialog = page.getByRole("dialog", { name: title });
      await button(dialog, feedWorkout.comments.reportTitle).click();
      const form = dialog.getByRole("region", { name: feedWorkout.comments.reportTitle });
      await form.getByLabel(feedWorkout.report.reason).fill("Not kind");
      await button(form, feedWorkout.report.confirm).click();
      await expect(form.getByText(feedWorkout.report.sent)).toBeVisible();

      await dialog.getByRole("button", { name: startsWith(block.action) }).click();
      await button(page, block.confirm).click();
      await expect(dialog).toBeHidden();
      await expect(button(page, details)).toHaveCount(0);

      await page.goto("/social");
      await waitForApp(page);
      const unblock = page.getByRole("button", {
        name: social.blocked.unblockFor.replace("{{name}}", account.username),
      });
      await unblock.click();
      await expect(unblock).toHaveCount(0);
      await page.goto("/");
      await waitForApp(page);
      await expect(button(page, details)).toBeVisible();
      expect(athleteAccount.username).not.toBe(account.username);
    } finally {
      await owner.close();
    }
  });

  test("points history and all badges are one step from the Dashboard", async ({ page }) => {
    const title = uniqueName("Points");
    const { id } = await logWorkout(page, title);
    await expect
      .poll(async () => (await fetchSession(page, id)).points, { timeout: 30_000 })
      .toBeGreaterThan(0);

    await page.goto("/dashboard");
    await waitForApp(page);
    await page.getByRole("link", { name: dashboard.pointsHistoryLink }).click();
    await expect(page.getByRole("heading", { level: 1, name: pointsHistory.title })).toBeVisible();
    await expect(
      page.getByText(pointsHistory.session.replace("{{title}}", title), { exact: true }),
    ).toBeVisible();
    await expectNoSidewaysScroll(page);

    await page.getByRole("link", { name: pointsHistory.back }).click();
    await page.getByRole("link", { name: badges.all }).click();
    await expect(page.getByRole("heading", { level: 1, name: badges.title })).toBeVisible();
    await expect(page.getByText(badges.items.first_session.name, { exact: true })).toBeVisible();
    await expect(page.getByText(startsWith(badges.earnedOn)).first()).toBeVisible();
    // Badges for features that don't exist yet are left out.
    await expect(page.getByText("Backup Bard")).toHaveCount(0);
    await expectNoSidewaysScroll(page);
  });
});
