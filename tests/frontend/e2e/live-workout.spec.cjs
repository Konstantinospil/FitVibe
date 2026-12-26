// Test ownership: #365 (live workout execution, ADR-043); reload/resume and rounds: #290.
// Session page → Start → record against the real backend: complete a set with
// changed values, skip one, add one and complete it, pause and resume, then
// finish. Reloading mid-rest and while paused loses nothing, because the screen
// is rebuilt from the server's session. The saved workout keeps each set's
// outcome and the time paused.
const { test, expect } = require("./fixtures.cjs");
const { preparePage, waitForApp } = require("./server-helpers.cjs");
const {
  BASE_HOUR,
  DAY_MS,
  at,
  createExercise,
  createPlannedSession,
  fetchSession,
  scheduleDays,
} = require("./schedule-helpers.cjs");
const {
  planner,
  sessionDetail,
  workoutEditor,
} = require("../../../apps/frontend/src/i18n/locales/en/common.json");
const liveWorkout = require("../../../apps/frontend/src/i18n/locales/en/liveWorkout.json");

test.use({ timezoneId: "UTC" });

// A day no other planner spec schedules on, so this workout never overlaps theirs.
const LIVE_DAY_OFFSET = 3;

// Rest after each set. Long enough that the countdown is still running after a
// reload on a slow runner, so the test can see it resume rather than restart.
const REST_SEC = 120;

/** Seconds shown by a `m:ss` or `h:mm:ss` clock (formatClock). */
const clockSeconds = (text) =>
  text
    .trim()
    .split(":")
    .reduce((total, part) => total * 60 + Number(part), 0);

/** Reloads the live workout and waits until the server's session is shown again. */
async function reloadLiveWorkout(page, session) {
  await page.reload();
  await waitForApp(page);
  await expect(page).toHaveURL(new RegExp(`/start/${session.id}$`));
  // While loading, the heading reads "Live workout"; the workout's title means it loaded.
  await expect(page.getByRole("heading", { level: 1, name: session.title })).toBeVisible();
}

/** Finds an exercise in the picker, whose list holds only the first of the catalogue. */
async function chooseExercise(page, name) {
  await page.getByPlaceholder(planner.exerciseSearchPlaceholder).fill(name);
  await page
    .getByRole("combobox", { name: workoutEditor.fields.exercise })
    .selectOption({ label: name });
}

const fill = (template, values) =>
  Object.entries(values).reduce(
    (text, [name, value]) => text.replace(`{{${name}}}`, String(value)),
    template,
  );

/** Short rounds, so a test can wait for them. */
const TABATA = { rounds: 2, work_sec: 4, rest_sec: 3 };

/** Starts a two-round interval workout live. */
async function startIntervals(page, testInfo, hour) {
  const exercise = await createExercise(page, `Sprint ${testInfo.testId}-${Date.now()}`);
  const { today } = scheduleDays();
  const session = await createPlannedSession(page, {
    title: `Intervals ${testInfo.testId}`,
    plannedAt: at(new Date(today.getTime() + LIVE_DAY_OFFSET * DAY_MS), hour, 0),
    extra: {
      exercises: [
        {
          order: 1,
          exercise_id: exercise.id,
          block_ref: 1,
          sets: Array.from({ length: TABATA.rounds }, (_, index) => ({
            order: index + 1,
            planned: { duration_sec: TABATA.work_sec, rest_sec: TABATA.rest_sec },
          })),
        },
      ],
      blocks: [{ ref: 1, kind: "interval", ...TABATA }],
    },
  });
  await page.goto(`/start/${session.id}`);
  await waitForApp(page);
  await page.getByRole("button", { name: workoutEditor.actions.start, exact: true }).click();
  return session;
}

test.describe("Live workout", () => {
  test.beforeEach(async ({ page, athleteAccount }) => {
    await preparePage(page, { authenticated: true, account: athleteAccount });
  });

  test("start a planned workout, record each set as it happens and finish", async ({
    page,
  }, testInfo) => {
    // One scenario with many saves: allow twice the default budget.
    test.setTimeout(60_000);
    const exerciseName = `Live squat ${testInfo.testId}`;
    const title = `Live ${testInfo.testId}`;
    const exercise = await createExercise(page, exerciseName);
    const { today } = scheduleDays();
    const session = await createPlannedSession(page, {
      title,
      plannedAt: at(new Date(today.getTime() + LIVE_DAY_OFFSET * DAY_MS), BASE_HOUR + 3, 40),
      extra: {
        exercises: [
          {
            order: 1,
            exercise_id: exercise.id,
            sets: [
              {
                order: 1,
                status: "planned",
                planned: { reps: 5, weight_kg: 60, rest_sec: REST_SEC },
              },
              {
                order: 2,
                status: "planned",
                planned: { reps: 5, weight_kg: 60, rest_sec: REST_SEC },
              },
            ],
          },
        ],
      },
    });

    await page.goto(`/sessions/${session.id}`);
    await page.getByRole("button", { name: workoutEditor.actions.start, exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`/start/${session.id}$`));

    // Set 1 starts from its target; the athlete did one more repetition.
    const current = page.locator("form.live-set");
    await expect(current.getByRole("heading", { level: 2, name: exerciseName })).toBeVisible();
    await expect(
      current.getByText(fill(liveWorkout.current.setOf, { number: 1, count: 2 })),
    ).toBeVisible();
    await expect(current.getByLabel(workoutEditor.fields.repetitions)).toHaveValue("5");
    await current.getByLabel(workoutEditor.fields.repetitions).fill("6");
    await current.getByRole("button", { name: liveWorkout.actions.completeSet }).click();

    // Set 2: the rest countdown runs after the recorded set; this one is skipped.
    await expect(
      current.getByText(fill(liveWorkout.current.setOf, { number: 2, count: 2 })),
    ).toBeVisible();
    const restTimer = page
      .getByText(liveWorkout.rest, { exact: true })
      .locator("..")
      .getByRole("timer");
    await expect(restTimer).toBeVisible();
    const restBeforeReload = clockSeconds(await restTimer.innerText());
    expect(restBeforeReload).toBeLessThanOrEqual(REST_SEC);

    // Reload mid-rest: the same set is current, its target is prefilled again, and
    // the countdown continues from the recorded set's server timestamp.
    await reloadLiveWorkout(page, session);
    await expect(
      current.getByText(fill(liveWorkout.current.setOf, { number: 2, count: 2 })),
    ).toBeVisible();
    await expect(current.getByLabel(workoutEditor.fields.repetitions)).toHaveValue("5");
    await expect(restTimer).toBeVisible();
    const restAfterReload = clockSeconds(await restTimer.innerText());
    expect(restAfterReload).toBeGreaterThan(0);
    expect(restAfterReload).toBeLessThanOrEqual(restBeforeReload);

    // The athlete is ready early: the rest ends and the set's own time starts.
    await page.getByRole("button", { name: liveWorkout.actions.endRest }).click();
    await expect(page.getByText(liveWorkout.setTime, { exact: true })).toBeVisible();
    await expect(restTimer).toHaveCount(0);

    await current.getByRole("button", { name: liveWorkout.actions.skipSet }).click();
    await expect(page.getByText(liveWorkout.current.done)).toBeVisible();

    // An extra set starts from the last target.
    await page
      .getByRole("button", { name: fill(liveWorkout.actions.addSetTo, { name: exerciseName }) })
      .click();
    await expect(
      current.getByText(fill(liveWorkout.current.setOf, { number: 3, count: 3 })),
    ).toBeVisible();
    await expect(current.getByLabel(workoutEditor.fields.repetitions)).toHaveValue("5");
    await current.getByRole("button", { name: liveWorkout.actions.completeSet }).click();
    await expect(page.getByText(liveWorkout.current.done)).toBeVisible();

    // The first set is corrected; the added one is marked as added.
    await page
      .getByRole("button", {
        name: fill(liveWorkout.actions.correctSetOf, { number: 1, name: exerciseName }),
      })
      .click();
    await expect(current.getByLabel(workoutEditor.fields.repetitions)).toHaveValue("6");
    await current.getByLabel(workoutEditor.fields.repetitions).fill("7");
    await current.getByRole("button", { name: liveWorkout.actions.saveCorrection }).click();
    await expect(page.getByText(liveWorkout.current.done)).toBeVisible();
    await expect(page.getByText(`${sessionDetail.actual} · ${sessionDetail.added}`)).toBeVisible();

    // Another exercise is skipped again: it stays in the record, marked as skipped.
    await chooseExercise(page, exerciseName);
    await page
      .getByRole("button", { name: workoutEditor.actions.addExercise, exact: true })
      .click();
    await expect(
      current.getByText(fill(liveWorkout.current.setOf, { number: 1, count: 1 })),
    ).toBeVisible();
    // One more is done at once, before the exercise that was due.
    await chooseExercise(page, exerciseName);
    await page.getByRole("button", { name: liveWorkout.actions.addExerciseNow }).click();
    await expect(page.getByRole("listitem").filter({ hasText: exerciseName })).toHaveCount(3);
    const withAdded = await fetchSession(page, session.id);
    expect(withAdded.exercises.map(({ order_index }) => order_index)).toEqual([1, 2, 3]);
    for (let left = 2; left > 0; left -= 1) {
      await expect(
        page.getByRole("button", {
          name: fill(liveWorkout.actions.skipExercise, { name: exerciseName }),
        }),
      ).toHaveCount(left);
      await page
        .getByRole("button", {
          name: fill(liveWorkout.actions.skipExercise, { name: exerciseName }),
        })
        .first()
        .click();
    }
    await expect(page.getByText(liveWorkout.current.done)).toBeVisible();

    await page.getByRole("button", { name: liveWorkout.actions.pause, exact: true }).click();
    await expect(page.getByText(liveWorkout.pausedNotice)).toBeVisible();

    // Reload while paused: the workout is still paused, then resumes as normal.
    await reloadLiveWorkout(page, session);
    await expect(page.getByText(liveWorkout.pausedNotice)).toBeVisible();
    await expect(page.getByText(liveWorkout.current.done)).toBeVisible();
    await page.getByRole("button", { name: liveWorkout.actions.resume, exact: true }).click();
    await expect(page.getByText(liveWorkout.pausedNotice)).toHaveCount(0);

    await page.getByRole("button", { name: liveWorkout.actions.finish, exact: true }).click();
    const dialog = page.getByRole("dialog", { name: liveWorkout.finish.title });
    await expect(dialog.getByText(liveWorkout.finish.done).locator("..")).toContainText("2");
    await dialog.getByRole("button", { name: liveWorkout.actions.saveCompleted }).click();

    await expect(page).toHaveURL(new RegExp(`/sessions/${session.id}$`));
    await expect(page.getByText(sessionDetail.completed, { exact: true })).toBeVisible();
    await expect(page.getByText(sessionDetail.skipped, { exact: true })).toHaveCount(1);

    const saved = await fetchSession(page, session.id);
    expect(saved).toMatchObject({
      status: "completed",
      completion_outcome: "completed",
      paused_at: null,
    });
    expect(saved.paused_seconds).toBeGreaterThanOrEqual(0);
    expect(saved.exercises.map(({ status, source }) => ({ status, source }))).toEqual([
      expect.objectContaining({ source: "prescribed" }),
      { status: "skipped", source: "added" },
      { status: "skipped", source: "added" },
    ]);
    // How long the first set took, kept through its correction.
    expect(saved.exercises[0].sets[0].work_sec).toEqual(expect.any(Number));
    expect(saved.exercises[0].sets).toEqual([
      expect.objectContaining({
        order_index: 1,
        status: "completed",
        source: "prescribed",
        reps: 7,
        weight_kg: 60,
      }),
      expect.objectContaining({
        order_index: 2,
        status: "skipped",
        source: "prescribed",
        reps: null,
      }),
      expect.objectContaining({
        order_index: 3,
        status: "completed",
        source: "added",
        reps: 5,
        weight_kg: 60,
      }),
    ]);
  });

  test("interval rounds run by themselves: work, rest and the next round (ADR-069)", async ({
    page,
  }, testInfo) => {
    const session = await startIntervals(page, testInfo, BASE_HOUR + 5);

    const round = (number) =>
      page.getByText(fill(liveWorkout.current.roundOf, { number, count: TABATA.rounds }));
    await expect(round(1)).toBeVisible();
    await expect(page.getByText(liveWorkout.work, { exact: true })).toBeVisible();
    // Nothing is clicked from here on.
    await expect(page.getByText(liveWorkout.rest, { exact: true })).toBeVisible();
    await expect(round(2)).toBeVisible();
    await expect(page.getByText(liveWorkout.work, { exact: true })).toBeVisible();
    await expect(page.getByText(liveWorkout.current.done)).toBeVisible();

    const { exercises } = await fetchSession(page, session.id);
    expect(exercises[0].sets).toHaveLength(TABATA.rounds);
    for (const set of exercises[0].sets) {
      expect(set).toMatchObject({ status: "completed", duration_sec: TABATA.work_sec });
      expect(set.work_sec).toBeGreaterThanOrEqual(TABATA.work_sec);
    }
  });

  test("interval rounds go on while the page is in the background (ADR-069)", async ({
    page,
  }, testInfo) => {
    await page.clock.install();
    const session = await startIntervals(page, testInfo, BASE_HOUR + 6);
    await expect(page.getByText(liveWorkout.work, { exact: true })).toBeVisible();

    // The browser stops the page's clock until both rounds are over on the server's.
    const asleepSec = TABATA.rounds * (TABATA.work_sec + TABATA.rest_sec);
    await page.clock.pauseAt(Date.now() + 1000);
    await new Promise((resolve) => setTimeout(resolve, asleepSec * 1000));
    expect(
      (await fetchSession(page, session.id)).exercises[0].sets.map(({ status }) => status),
    ).toEqual(["planned", "planned"]);

    await page.clock.fastForward(asleepSec * 1000);
    await page.clock.resume();
    await expect(page.getByText(liveWorkout.current.done)).toBeVisible();

    // Each round has its own length and time, not those of the moment the page returned.
    const { sets } = (await fetchSession(page, session.id)).exercises[0];
    expect(sets.map(({ work_sec }) => work_sec)).toEqual([TABATA.work_sec, TABATA.work_sec]);
    const [first, second] = sets.map(({ recorded_at }) => Date.parse(recorded_at));
    expect(second - first).toBe((TABATA.rest_sec + TABATA.work_sec) * 1000);
  });
});
