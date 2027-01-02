import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test, type Page } from "@playwright/test";
import { AxeBuilder } from "@axe-core/playwright";
import { prepareVisualPage } from "../helpers/capture.js";
import { skipUnlessMatrix } from "../helpers/project.js";
import { assertNoHorizontalOverflow } from "../helpers/responsive.js";

// Test ownership: VIZ-RESP-05 (no horizontal overflow, long translations) and the
// app shell's landmark structure. No screenshots: these run once (light, lg) and
// resize through every width themselves, so no baselines are involved.

const LOCALES_DIR = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../../../apps/frontend/src/i18n/locales",
);
// Every shipped locale, including ones added later.
const LOCALES = fs
  .readdirSync(LOCALES_DIR, { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .map((entry) => entry.name)
  .sort();

// Breakpoint edges (720, 768, 1024, 1280), common devices (320–390, 1366, 1440)
// and the widths between them, where layouts most often break.
const WIDTHS = [320, 360, 390, 480, 640, 720, 768, 900, 1024, 1180, 1280, 1366, 1440];
const HEIGHT = 900;

const LIVE_SESSION_ID = "guard-live";
const LIVE_ROUTE = `/start/${LIVE_SESSION_ID}`;
const APP_ROUTES = [
  "/",
  "/calendar",
  "/log",
  "/start",
  "/insights",
  "/library",
  "/dashboard",
  "/settings",
  LIVE_ROUTE,
];
const PUBLIC_ROUTES = ["/login", "/register", "/forgot-password", "/terms"];

const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;

/**
 * Workout history and a plan for today, so the narrow history columns (Home's
 * previous activities, Calendar's history and day view) render real cards.
 * Titles are long on purpose: users type them, and one is a single unbroken
 * token like the generated titles in E2E.
 */
async function useWorkoutHistory(page: Page) {
  const now = Date.now();
  const session = (id: string, title: string, offsetMs: number, completed: boolean) => ({
    id,
    owner_id: "user-123",
    title,
    planned_at: new Date(now + offsetMs).toISOString(),
    planned_duration_min: 60,
    status: completed ? "completed" : "planned",
    visibility: "private",
    completed_at: completed ? new Date(now + offsetMs + HOUR_MS).toISOString() : null,
    points: completed ? 120 : null,
    exercise_count: 6,
  });
  const data = [
    session(
      "guard-1",
      "Upper-body strength and conditioning with a mobility finisher",
      -DAY_MS,
      true,
    ),
    session("guard-2", "Done 2ff532f696b27b61e829-e815abe678e928576b65", -3 * DAY_MS, true),
    session(
      "guard-3",
      "Long intervals, tempo and threshold work before the race",
      2 * HOUR_MS,
      false,
    ),
  ];
  await page.route(/\/api\/v1\/sessions(\?|$)/, (route) =>
    route.request().method() === "GET"
      ? route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({ data, total: data.length, limit: 20, offset: 0 }),
        })
      : route.fallback(),
  );
}

/** A workout in progress for `/start/:id` (#365): a recorded set, a due one and an added exercise. */
async function useLiveWorkout(page: Page) {
  const set = (id: string, order: number, values: object = {}) => ({
    id,
    order_index: order,
    status: "planned",
    source: "prescribed",
    planned: { reps: 8, weight_kg: 102.5, rest_sec: 90 },
    ...values,
  });
  const startedAt = new Date(Date.now() - HOUR_MS).toISOString();
  const live = {
    id: LIVE_SESSION_ID,
    owner_id: "guard-owner",
    title: "Long intervals, tempo and threshold work before the race",
    planned_at: startedAt,
    planned_duration_min: 60,
    status: "in_progress",
    visibility: "private",
    started_at: startedAt,
    paused_at: null,
    paused_seconds: 0,
    set_started_at: startedAt,
    exercises: [
      {
        id: "guard-exercise-1",
        session_id: LIVE_SESSION_ID,
        exercise_name: "Single-arm dumbbell bench-supported row",
        order_index: 1,
        status: "planned",
        source: "prescribed",
        sets: [
          set("guard-set-1", 1, { status: "completed", reps: 8, weight_kg: 102.5, work_sec: 45 }),
          set("guard-set-2", 2),
        ],
      },
      {
        id: "guard-exercise-2",
        session_id: LIVE_SESSION_ID,
        exercise_name: "Plank",
        order_index: 2,
        status: "planned",
        source: "added",
        sets: [set("guard-set-3", 1, { source: "added", planned: { duration_sec: 60 } })],
      },
    ],
  };
  await page.route(`**/api/v1/sessions/${LIVE_SESSION_ID}`, (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(live),
    }),
  );
}

async function useLocale(page: Page, locale: string) {
  // Registered after prepareVisualPage, so these run last and win.
  await page.addInitScript((code: string) => {
    window.localStorage.setItem("fitvibe:language", code);
  }, locale);
  await page.route("**/api/v1/users/me/preferences", (route) =>
    route.request().method() === "GET"
      ? route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            language: locale,
            measurementSystem: "metric",
            bodyWeightUnit: "kg",
            loadUnit: "kg",
          }),
        })
      : route.fallback(),
  );
}

async function settle(page: Page) {
  // Layout, then ResizeObserver-driven state (header compaction), then paint.
  await page.evaluate(
    () =>
      new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
      ),
  );
}

async function openPage(page: Page, route: string) {
  await page.setViewportSize({ width: WIDTHS[WIDTHS.length - 1], height: HEIGHT });
  await page.goto(route, { waitUntil: "networkidle" });
  await expect(page.locator("h1").first()).toBeVisible();
  await expect(page.locator('[data-component="error-boundary"]')).toHaveCount(0);
}

const SURFACES = [
  { name: "app", routes: APP_ROUTES, authenticated: true },
  { name: "public", routes: PUBLIC_ROUTES, authenticated: false },
] as const;

for (const locale of LOCALES) {
  for (const surface of SURFACES) {
    test(`no horizontal overflow at any width — ${surface.name} pages, ${locale}`, async ({
      page,
    }, testInfo) => {
      skipUnlessMatrix(testInfo, { themes: ["light"], viewports: ["lg"] });
      test.setTimeout(180_000);
      await prepareVisualPage(page, testInfo, { authenticated: surface.authenticated });
      await useLocale(page, locale);
      await useWorkoutHistory(page);
      await useLiveWorkout(page);

      const failures: string[] = [];
      for (const route of surface.routes) {
        await openPage(page, route);
        // Narrowing then widening again: layout must depend on the width only,
        // not on the path the window took to get there.
        for (const width of [...WIDTHS].reverse().concat(WIDTHS.slice(1))) {
          await page.setViewportSize({ width, height: HEIGHT });
          await settle(page);
          try {
            await assertNoHorizontalOverflow(page);
          } catch (error) {
            failures.push(`[${locale} ${route} ${width}px] ${(error as Error).message}`);
          }
        }
      }

      expect(failures, failures.join("\n\n")).toEqual([]);
    });
  }
}

test("app pages have exactly one top-level main landmark", async ({ page }, testInfo) => {
  skipUnlessMatrix(testInfo, { themes: ["light"], viewports: ["lg"] });
  await prepareVisualPage(page, testInfo, { authenticated: true });
  await useLiveWorkout(page);

  for (const route of APP_ROUTES) {
    await openPage(page, route);
    const results = await new AxeBuilder({ page })
      .withRules(["landmark-one-main", "landmark-no-duplicate-main", "landmark-main-is-top-level"])
      .analyze();
    expect(
      results.violations.map((violation) => `${route}: ${violation.id}`),
      `landmark violations on ${route}`,
    ).toEqual([]);
  }
});
