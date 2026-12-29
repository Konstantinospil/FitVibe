// Test ownership: #366 (US-3.3, US-3.4, US-3.5, US-3.6, US-3.8, US-4.6).
// Two registered athletes against the real backend. The first shares a workout from
// its session page; the second finds it on Home, nods it onto the Billboard, bookmarks
// it, follows the athlete, comments on it, copies it into their own plan and does it now. A second
// scenario saves a workout to the Library and plans it again.
const { test, expect } = require("./fixtures.cjs");
const {
  createFirstLoginAccount,
  ensureEssentialCookieConsent,
  ensureSeededOnboardingComplete,
  preparePage,
  waitForApp,
} = require("./server-helpers.cjs");
const {
  DAY_MS,
  createExercise,
  createPlannedSession,
  fetchSession,
  scheduleDays,
} = require("./schedule-helpers.cjs");
const liveWorkout = require("../../../apps/frontend/src/i18n/locales/en/liveWorkout.json");
const {
  feedWorkout,
  follow,
  librarySurface,
  sessionDetail,
} = require("../../../apps/frontend/src/i18n/locales/en/common.json");

// Start fields take local time; in UTC they equal what the server stores.
test.use({ timezoneId: "UTC", athleteGroup: "community" });

const HOUR_MS = 3_600_000;
const COPY_DAY_OFFSET = 2;
const REPLAN_DAY_OFFSET = 3;
const KEPT_COMMENT = "Strong pace on the last set";
const REMOVED_COMMENT = "Posted by mistake";

const startIn = (days) => {
  const { today } = scheduleDays();
  return new Date(today.getTime() + days * DAY_MS + 9 * HOUR_MS);
};
const inputValue = (date) => date.toISOString().slice(0, "2026-01-01T00:00".length);
const startsWith = (template) => new RegExp(`^${template.split("{{")[0]}`);
const detailsName = (title) => sessionDetail.details.replace("{{title}}", title);
// The test ID repeats on a retry, when the first attempt's workouts still exist.
const uniqueName = (label) => `${label} ${Date.now()}`;
const sessionIdOf = (page) => new URL(page.url()).pathname.split("/").pop();

test.describe("Community", () => {
  test.describe.configure({ timeout: 120_000 });

  test.beforeEach(async ({ page, athleteAccount }) => {
    await preparePage(page, { authenticated: true, account: athleteAccount });
  });

  test("share, nod, bookmark, follow, comment, copy and start a workout", async ({
    page,
    browser,
  }, testInfo) => {
    const title = uniqueName("Shared");
    const ownerPage = await browser.newPage();
    let sharedId;
    try {
      await createFirstLoginAccount(ownerPage, {
        testId: "community-owner",
        retry: testInfo.retry,
        repeatEachIndex: testInfo.repeatEachIndex,
      });
      await ensureSeededOnboardingComplete(ownerPage);
      await ensureEssentialCookieConsent(ownerPage);
      const logged = await createPlannedSession(ownerPage, {
        title,
        plannedAt: new Date(Date.now() - HOUR_MS),
        extra: { status: "completed" },
      });
      sharedId = logged.id;

      await ownerPage.goto(`/sessions/${sharedId}`);
      await waitForApp(ownerPage);
      await ownerPage.getByRole("button", { name: sessionDetail.shareToFeed, exact: true }).click();
      await expect
        .poll(async () => (await fetchSession(ownerPage, sharedId)).visibility)
        .toBe("public");
    } finally {
      await ownerPage.close();
    }

    // Home: only the news feed shows it until it has a nod, then the Billboard does too.
    await page.goto("/");
    await waitForApp(page);
    const details = page.getByRole("button", { name: detailsName(title), exact: true });
    await expect(details).toHaveCount(1);
    await details.click();
    const dialog = page.getByRole("dialog", { name: title });
    await dialog.getByRole("button", { name: /give a nod$/ }).click();
    await expect(dialog.getByRole("button", { name: /remove your nod$/ })).toBeVisible();
    await dialog.getByRole("button", { name: feedWorkout.actions.bookmark, exact: true }).click();
    await expect(
      dialog.getByRole("button", { name: feedWorkout.actions.unbookmark, exact: true }),
    ).toBeVisible();
    await dialog.getByRole("button", { name: startsWith(follow.follow) }).click();
    await expect(dialog.getByRole("button", { name: startsWith(follow.unfollow) })).toBeVisible();

    // Comment twice, then take one back; the other is still there after a reload.
    const { comments } = feedWorkout;
    const discussion = dialog.getByRole("region", { name: comments.title, exact: true });
    await expect(discussion.getByText(comments.empty)).toBeVisible();
    for (const body of [KEPT_COMMENT, REMOVED_COMMENT]) {
      await discussion.getByLabel(comments.add, { exact: true }).fill(body);
      await discussion.getByRole("button", { name: comments.submit, exact: true }).click();
      await expect(discussion.getByRole("listitem").filter({ hasText: body })).toBeVisible();
    }
    await discussion
      .getByRole("listitem")
      .filter({ hasText: REMOVED_COMMENT })
      .getByRole("button", { name: comments.remove, exact: true })
      .click();
    await expect(discussion.getByText(REMOVED_COMMENT)).toBeHidden();
    await page.reload();
    await waitForApp(page);
    await details.first().click();
    await expect(discussion.getByText(KEPT_COMMENT)).toBeVisible();
    await expect(discussion.getByRole("listitem")).toHaveCount(1);
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(details).toHaveCount(2);

    // Copy it: a private, planned session that credits its source.
    await details.first().click();
    const start = startIn(COPY_DAY_OFFSET);
    await dialog.getByLabel(feedWorkout.copy.start, { exact: true }).fill(inputValue(start));
    await dialog.getByRole("button", { name: feedWorkout.copy.confirm, exact: true }).click();
    await expect(page).toHaveURL(/\/sessions\/[0-9a-f-]+$/);
    await expect(page.getByText(startsWith(sessionDetail.copiedFrom))).toBeVisible();
    const copy = await fetchSession(page, sessionIdOf(page));
    expect(copy).toMatchObject({
      title,
      status: "planned",
      visibility: "private",
      source_session_id: sharedId,
    });
    expect(new Date(copy.planned_at).toISOString()).toBe(start.toISOString());

    // Do it now: another copy, already running (#290).
    await page.goto("/");
    await waitForApp(page);
    await details.first().click();
    await dialog
      .getByRole("button", { name: librarySurface.workouts.actions.start, exact: true })
      .click();
    await expect(page).toHaveURL(/\/start\/[0-9a-f-]+$/);
    await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
    const running = sessionIdOf(page);
    expect(running).not.toBe(copy.id);
    expect(await fetchSession(page, running)).toMatchObject({
      status: "in_progress",
      visibility: "private",
      source_session_id: sharedId,
    });
    await page.getByRole("button", { name: liveWorkout.actions.finish, exact: true }).click();
    await page
      .getByRole("dialog", { name: liveWorkout.finish.title })
      .getByRole("button", { name: liveWorkout.actions.saveCompleted, exact: true })
      .click();
    await expect(page).toHaveURL(new RegExp(`/sessions/${running}$`));

    // The bookmark is in the Library and can be removed from there.
    await page.goto("/library?tab=bookmarks");
    await waitForApp(page);
    await details.click();
    await dialog.getByRole("button", { name: feedWorkout.actions.unbookmark, exact: true }).click();
    await expect(page.getByText(librarySurface.bookmarks.empty)).toBeVisible();

    // The Dashboard lists the followed athlete, who can be unfollowed there.
    await page.goto("/dashboard");
    await waitForApp(page);
    await page.getByRole("button", { name: startsWith(follow.unfollow) }).click();
    await expect(page.getByText(follow.empty.following)).toBeVisible();
  });

  test("save a workout to the Library and plan it again", async ({ page }) => {
    const title = uniqueName("Reusable");
    const exercise = await createExercise(page, uniqueName("Library press"));
    const original = await createPlannedSession(page, {
      title,
      plannedAt: startIn(1),
      extra: { exercises: [{ exercise_id: exercise.id, order: 1 }] },
    });

    await page.goto(`/sessions/${original.id}`);
    await waitForApp(page);
    await page.getByRole("button", { name: sessionDetail.workout.save, exact: true }).click();
    await page.getByRole("link", { name: sessionDetail.workout.open, exact: true }).click();
    await expect(page).toHaveURL(/\/library\?tab=workouts$/);

    const { actions, plan } = librarySurface.workouts;
    // Newest first, so the first card is the one just saved.
    await page.getByRole("button", { name: actions.plan, exact: true }).first().click();
    const dialog = page.getByRole("dialog", { name: plan.title.replace("{{name}}", title) });
    const start = startIn(REPLAN_DAY_OFFSET);
    await dialog.getByLabel(plan.start, { exact: true }).fill(inputValue(start));
    await dialog.getByRole("button", { name: plan.confirm, exact: true }).click();

    await expect(page).toHaveURL(/\/sessions\/[0-9a-f-]+$/);
    await expect.poll(() => sessionIdOf(page)).not.toBe(original.id);
    const planned = await fetchSession(page, sessionIdOf(page));
    expect(planned).toMatchObject({ status: "planned", visibility: "private" });
    expect(new Date(planned.planned_at).toISOString()).toBe(start.toISOString());
    expect(planned.exercises).toHaveLength(1);
    expect(planned.exercises[0]).toMatchObject({ exercise_id: exercise.id });
  });
});
