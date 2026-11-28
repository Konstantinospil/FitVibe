// Test ownership: #289 (entry-point navigation, Home → Plan).
// Home → Calendar → Plan a workout against the real backend: the athlete leaves
// Home through the main navigation, picks a day, plans a workout with one
// exercise in the workout editor, finds it under that day and opens it. The
// server stores it as a planned, private workout at the start of that day.
const { test, expect } = require("./fixtures.cjs");
const { preparePage, waitForApp } = require("./server-helpers.cjs");
const {
  DAY_MS,
  createExercise,
  escapeRegExp,
  fetchSession,
  scheduleDays,
  switchView,
} = require("./schedule-helpers.cjs");
const {
  calendarSurface,
  homeSurface,
  navigation,
  sessionDetail,
  workoutEditor,
} = require("../../../apps/frontend/src/i18n/locales/en/common.json");

// Dates below are computed in UTC, so the browser renders the same calendar days.
test.use({ timezoneId: "UTC" });

// Planning from the Calendar saves at the start of the selected day. Other specs on
// the worker's account schedule today and up to three days ahead, so this one uses
// a day none of them touch.
const PLAN_DAY_OFFSET = 4;

test.describe("Home → Plan", () => {
  test.beforeEach(async ({ page, athleteAccount }) => {
    await preparePage(page, { authenticated: true, account: athleteAccount });
  });

  test("plan a workout from Home through the Calendar and open it", async ({ page }, testInfo) => {
    // Navigation, the editor and a save in one scenario: allow twice the default budget.
    test.setTimeout(60_000);
    const exerciseName = `Plan press ${testInfo.testId}`;
    const title = `Planned ${testInfo.testId}`;
    const exercise = await createExercise(page, exerciseName);
    const { today } = scheduleDays();
    const planDay = new Date(today.getTime() + PLAN_DAY_OFFSET * DAY_MS);

    await page.goto("/");
    await waitForApp(page);
    await expect(page.getByRole("heading", { level: 1, name: homeSurface.title })).toBeVisible();

    await page
      .getByRole("navigation", { name: navigation.main, exact: true })
      .getByRole("link", { name: navigation.calendar, exact: true })
      .click();
    await expect(page).toHaveURL(/\/calendar$/);
    await expect(
      page.getByRole("heading", { level: 1, name: calendarSurface.title }),
    ).toBeVisible();

    // Pick the day to plan for.
    await switchView(page, calendarSurface.views.day);
    const nextDay = page.getByRole("button", {
      name: calendarSurface.navigation.nextDay,
      exact: true,
    });
    for (let step = 0; step < PLAN_DAY_OFFSET; step += 1) {
      await nextDay.click();
    }

    await page.getByRole("button", { name: calendarSurface.actions.plan, exact: true }).click();
    const editor = page.getByRole("dialog", { name: workoutEditor.title });
    await expect(editor).toBeVisible();
    await editor.getByLabel(workoutEditor.fields.name, { exact: true }).fill(title);

    await editor
      .getByRole("textbox", {
        name: new RegExp(`^${escapeRegExp(workoutEditor.fields.exercise)} `),
      })
      .fill(exerciseName);
    const exerciseList = editor.getByRole("combobox", {
      name: workoutEditor.fields.exercise,
      exact: true,
    });
    await expect(exerciseList.getByRole("option", { name: exerciseName })).toHaveCount(1);
    await exerciseList.selectOption({ label: exerciseName });
    await editor
      .getByRole("button", { name: workoutEditor.actions.addExercise, exact: true })
      .first()
      .click();

    await editor.getByRole("button", { name: workoutEditor.actions.plan, exact: true }).click();
    await expect(editor).toBeHidden();

    // The workout is listed under the chosen day; it stays on the Calendar.
    await expect(page).toHaveURL(/\/calendar$/);
    const details = page
      .getByRole("button", {
        name: sessionDetail.details.replace("{{title}}", title),
        exact: true,
      })
      .first();
    await expect(details).toBeVisible();
    await details.click();

    await expect(page).toHaveURL(/\/sessions\/[0-9a-f-]+$/);
    const sessionId = new URL(page.url()).pathname.split("/").pop();
    await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
    // Only a planned workout offers Start.
    await expect(
      page.getByRole("button", { name: workoutEditor.actions.start, exact: true }),
    ).toBeVisible();

    const saved = await fetchSession(page, sessionId);
    expect(saved).toMatchObject({
      title,
      status: "planned",
      visibility: "private",
      started_at: null,
      completed_at: null,
    });
    expect(new Date(saved.planned_at).toISOString()).toBe(planDay.toISOString());
    expect(saved.exercises).toHaveLength(1);
    expect(saved.exercises[0]).toMatchObject({ exercise_id: exercise.id });
  });
});
