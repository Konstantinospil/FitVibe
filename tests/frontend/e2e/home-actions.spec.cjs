// Test ownership: #288 (Home's New action), #290 (Start without a workout, ADR-069).
// Home's actions against the real backend. New opens the workout editor on Home and
// saves a planned, private workout. Start opens an empty workout, which is filled while
// training, is continued by the same action after leaving it, and is finished as an
// ordinary completed workout. Home's Plan, Log and Journal actions are covered by
// home-plan, manual-log and daily-tracking.
const { AxeBuilder } = require("@axe-core/playwright");
const { test, expect } = require("./fixtures.cjs");
const { preparePage, waitForApp } = require("./server-helpers.cjs");
const { createExercise, fetchSession } = require("./schedule-helpers.cjs");
const {
  homeSurface,
  planner,
  sessionDetail,
  workoutEditor,
} = require("../../../apps/frontend/src/i18n/locales/en/common.json");
const liveWorkout = require("../../../apps/frontend/src/i18n/locales/en/liveWorkout.json");

// These workouts are planned and in progress "now": keep them from other specs' athletes.
test.use({ timezoneId: "UTC", athleteGroup: "home-actions" });

const PHONE = { width: 320, height: 800 };
const WCAG_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

const button = (scope, name) => scope.getByRole("button", { name, exact: true });
const sessionIdOf = (page) => new URL(page.url()).pathname.split("/").pop();

/** Finds an exercise in the picker and adds it. */
async function addExercise(scope, name) {
  await scope.getByPlaceholder(planner.exerciseSearchPlaceholder).fill(name);
  await scope
    .getByRole("combobox", { name: workoutEditor.fields.exercise, exact: true })
    .selectOption({ label: name });
  await button(scope, workoutEditor.actions.addExercise).click();
}

async function openHome(page) {
  await page.goto("/");
  await waitForApp(page);
  await expect(page.getByRole("heading", { level: 1, name: homeSurface.title })).toBeVisible();
}

test.describe("Home actions", () => {
  test.beforeEach(async ({ page, athleteAccount }) => {
    await preparePage(page, { authenticated: true, account: athleteAccount });
  });

  test("New plans a workout without leaving Home and opens it", async ({ page }, testInfo) => {
    const title = `New ${testInfo.testId}`;
    const exercise = await createExercise(page, `New press ${testInfo.testId}-${Date.now()}`);

    await openHome(page);
    await button(page, homeSurface.actions.new).click();
    const editor = page.getByRole("dialog", { name: workoutEditor.title });
    await expect(editor).toBeVisible();
    await expect(page).toHaveURL(/\/$/);

    await editor.getByLabel(workoutEditor.fields.name).fill(title);
    await addExercise(editor, exercise.name);
    await button(editor, workoutEditor.actions.plan).click();

    await expect(page).toHaveURL(/\/sessions\/[0-9a-f-]+$/);
    await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
    const saved = await fetchSession(page, sessionIdOf(page));
    expect(saved).toMatchObject({ title, status: "planned", visibility: "private" });
    expect(saved.exercises.map(({ exercise_id }) => exercise_id)).toEqual([exercise.id]);
  });

  test("Start fills an empty workout, continues it and finishes it", async ({ page }, testInfo) => {
    // A workout from start to result, left once in between: allow twice the default budget.
    test.setTimeout(60_000);
    await page.setViewportSize(PHONE);
    const exercise = await createExercise(page, `Start squat ${testInfo.testId}-${Date.now()}`);

    await openHome(page);
    await button(page, workoutEditor.actions.start).click();
    await expect(page).toHaveURL(/\/start$/);
    const startEmpty = button(page, liveWorkout.start.action);
    await expect(startEmpty).toBeVisible();
    const { violations } = await new AxeBuilder({ page }).withTags(WCAG_TAGS).analyze();
    expect(violations).toEqual([]);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
      "no sideways scrolling",
    ).toBe(true);

    await startEmpty.click();
    await expect(page).toHaveURL(/\/start\/[0-9a-f-]+$/);
    const id = sessionIdOf(page);
    await expect(page.getByText(liveWorkout.current.empty)).toBeVisible();
    expect(await fetchSession(page, id)).toMatchObject({
      status: "in_progress",
      visibility: "private",
      exercises: [],
    });

    await addExercise(page, exercise.name);
    const current = page.locator("form.live-set");
    await current.getByLabel(workoutEditor.fields.repetitions).fill("5");
    await button(current, liveWorkout.actions.completeSet).click();
    await expect(page.getByText(liveWorkout.current.done)).toBeVisible();

    // Leave, and Start on Home finds the same workout with what was recorded.
    await openHome(page);
    await button(page, workoutEditor.actions.start).click();
    await expect(page).toHaveURL(new RegExp(`/start/${id}$`));
    await expect(page.getByText(liveWorkout.current.done)).toBeVisible();

    await button(page, liveWorkout.actions.finish).click();
    const dialog = page.getByRole("dialog", { name: liveWorkout.finish.title });
    await button(dialog, liveWorkout.actions.saveCompleted).click();
    await expect(page).toHaveURL(new RegExp(`/sessions/${id}$`));
    await expect(page.getByText(sessionDetail.completed, { exact: true })).toBeVisible();

    const saved = await fetchSession(page, id);
    expect(saved).toMatchObject({ status: "completed", completion_outcome: "completed" });
    expect(saved.exercises[0].sets).toEqual([
      expect.objectContaining({ status: "completed", reps: 5 }),
    ]);

    // Nothing is in progress any more, so Start offers a new workout.
    await page.goto("/start");
    await waitForApp(page);
    await expect(startEmpty).toBeVisible();
  });
});
