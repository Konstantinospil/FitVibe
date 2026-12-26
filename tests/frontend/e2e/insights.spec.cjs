// Test ownership: FR-007 (Analytics, MVP step 3: See progress) and FR-015
// (Vibe balance, MVP step 4).
// Home → Insights against the real backend: a logged workout shows in the
// totals, the trend and the personal records, and a heavier workout logged
// afterwards shows the moment Insights is opened again.
const { test, expect } = require("./fixtures.cjs");
const {
  APPLICATION_ORIGIN,
  getCsrfToken,
  preparePage,
  retryRateLimitedMutation,
  waitForApp,
} = require("./server-helpers.cjs");
const { DAY_MS, createExercise } = require("./schedule-helpers.cjs");
const {
  navigation,
  vibeBalance,
  vibes,
} = require("../../../apps/frontend/src/i18n/locales/en/common.json");
const insightsSurface = require("../../../apps/frontend/src/i18n/locales/en/insightsSurface.json");

const VIBE_ORDER = [
  "strength",
  "agility",
  "endurance",
  "explosivity",
  "intelligence",
  "regeneration",
];

test.use({ timezoneId: "UTC" });

// Minutes after midnight UTC, two days back, that no other spec logs at.
const LOG_MINUTE_OF_DAY = 6 * 60 + 17;
const LOG_DURATION_MIN = 20;

const fill = (template, values) =>
  Object.entries(values).reduce(
    (text, [name, value]) => text.replace(`{{${name}}}`, String(value)),
    template,
  );

/** Logs a completed past workout of one exercise in one request (ADR-042). */
async function logWorkout(page, { exerciseId, daysAgo, sets }) {
  const midnight = new Date();
  midnight.setUTCHours(0, 0, 0, 0);
  const plannedAt = new Date(midnight.getTime() - daysAgo * DAY_MS + LOG_MINUTE_OF_DAY * 60_000);
  const request = page.context().request;
  const csrfToken = await getCsrfToken(request, "logged workout");
  const response = await retryRateLimitedMutation(
    () =>
      request.post(`${APPLICATION_ORIGIN}/api/v1/sessions`, {
        data: {
          status: "completed",
          planned_at: plannedAt.toISOString(),
          planned_duration_min: LOG_DURATION_MIN,
          exercises: [
            {
              order: 1,
              exercise_id: exerciseId,
              sets: sets.map((set, index) => ({ order: index + 1, status: "completed", ...set })),
            },
          ],
        },
        headers: { Origin: APPLICATION_ORIGIN, "X-CSRF-Token": csrfToken },
      }),
    "log workout",
  );
  expect(response.status(), "workout logged").toBe(201);
}

test.describe("Insights", () => {
  test.beforeEach(async ({ page, athleteAccount }) => {
    await preparePage(page, { authenticated: true, account: athleteAccount });
  });

  test("shows a logged workout's totals, trend and records, and updates after the next one", async ({
    page,
  }, testInfo) => {
    test.setTimeout(60_000);
    const exerciseName = `Insight press ${testInfo.testId}`;
    const exercise = await createExercise(page, exerciseName);
    await logWorkout(page, {
      exerciseId: exercise.id,
      daysAgo: 2,
      sets: [
        { reps: 5, weight_kg: 100 },
        { reps: 8, weight_kg: 80 },
      ],
    });

    await page.goto("/");
    await waitForApp(page);
    await page
      .getByRole("navigation", { name: navigation.main, exact: true })
      .getByRole("link", { name: navigation.insights, exact: true })
      .click();
    await expect(page).toHaveURL(/\/insights$/);
    await expect(
      page.getByRole("heading", { level: 1, name: insightsSurface.title }),
    ).toBeVisible();

    // Totals: the worker's athlete may have other workouts, so only check presence.
    // Scoped to the metric cards: "Workouts" is also the trend's metric button and,
    // once the athlete has workouts in range, a trend table column header.
    const metricCards = page.locator('[data-component="metric-card"]');
    await expect(
      metricCards.getByText(insightsSurface.metrics.sessions, { exact: true }),
    ).toBeVisible();
    await expect(
      metricCards.getByText(insightsSurface.metrics.streak, { exact: true }),
    ).toBeVisible();

    // The trend's numbers are also a table, shown on request.
    await page.getByRole("button", { name: insightsSurface.chart.showTable, exact: true }).click();
    const table = page.getByRole("table", { name: insightsSurface.chart.sessionsDay });
    await expect(table).toBeVisible();
    await expect(table.getByRole("row")).not.toHaveCount(0);

    const record = page.getByText(exerciseName, { exact: true }).locator("../..");
    await expect(record).toContainText(
      fill(insightsSurface.records.heaviest, { load: "100 kg", reps: 5, date: "" }).replace(
        /, $/,
        "",
      ),
    );
    await expect(record).toContainText(
      fill(insightsSurface.records.mostRepsAtLoad, { reps: 8, load: "80 kg", date: "" }).replace(
        /, $/,
        "",
      ),
    );

    // A heavier workout, then back to Insights: the new record shows at once.
    await logWorkout(page, {
      exerciseId: exercise.id,
      daysAgo: 1,
      sets: [{ reps: 3, weight_kg: 110 }],
    });
    await page
      .getByRole("navigation", { name: navigation.main, exact: true })
      .getByRole("link", { name: navigation.home, exact: true })
      .click();
    await page
      .getByRole("navigation", { name: navigation.main, exact: true })
      .getByRole("link", { name: navigation.insights, exact: true })
      .click();
    await expect(page.getByText(exerciseName, { exact: true }).locator("../..")).toContainText(
      fill(insightsSurface.records.heaviest, { load: "110 kg", reps: 3, date: "" }).replace(
        /, $/,
        "",
      ),
    );
  });

  test("shows the Vibe balance for the period, with form once a Vibe is trained", async ({
    page,
  }, testInfo) => {
    test.setTimeout(60_000);
    const exercise = await createExercise(page, `Balance squat ${testInfo.testId}`);
    await logWorkout(page, {
      exerciseId: exercise.id,
      daysAgo: 2,
      sets: [{ reps: 5, weight_kg: 90 }],
    });

    await page.goto("/insights");
    await waitForApp(page);
    await expect(
      page.getByRole("heading", { name: insightsSurface.sections.vibeBalance, exact: true }),
    ).toBeVisible();

    const cards = page.locator('[data-component="vibe-balance-list"] > li');
    await expect(cards).toHaveCount(VIBE_ORDER.length);
    for (const [index, vibe] of VIBE_ORDER.entries()) {
      await expect(cards.nth(index)).toContainText(vibes[vibe].name);
    }
    // A strength workout gives Strength a share and a form, both written out.
    const strength = cards.first();
    await expect(strength).toContainText(fill(vibeBalance.share, { value: "" }).trim());
    await expect(strength).toContainText(fill(vibeBalance.form, { value: "" }).trim());
    await expect(strength).not.toContainText(vibeBalance.formNone);
    await expect(page.getByText(vibeBalance.formNote, { exact: true })).toBeVisible();
  });
});
