const { test, expect } = require("./fixtures.cjs");
const { preparePage, waitForApp } = require("./server-helpers.cjs");
const { navigation } = require("../../../apps/frontend/src/i18n/locales/en/common.json");
const insightsSurface = require("../../../apps/frontend/src/i18n/locales/en/insightsSurface.json");

test.describe("Active application surfaces", () => {
  test.beforeEach(async ({ page, athleteAccount }) => {
    await preparePage(page, { authenticated: true, account: athleteAccount });
  });

  test("authenticated Home renders the current production shell", async ({ page }) => {
    await page.goto("/");
    await waitForApp(page);

    await expect(page.getByRole("heading", { name: /^home$/i })).toBeVisible();
    const mainNavigation = page.getByRole("navigation", { name: navigation.main, exact: true });
    await expect(mainNavigation).toBeVisible();
    await expect(
      mainNavigation.getByRole("link", { name: navigation.home, exact: true }),
    ).toBeVisible();
    // The monthly Billboard replaced Trending workouts in the centre column (ADR-053).
    await expect(page.getByText(/^billboard$/i).first()).toBeVisible();
    await expect(page.getByText(/previous activities/i).first()).toBeVisible();
  });

  test("Calendar is reachable through the production navigation", async ({ page }) => {
    await page.goto("/");
    await waitForApp(page);

    const calendarLink = page.getByRole("link", { name: /^calendar$/i });
    await expect(calendarLink).toBeVisible();
    await calendarLink.click();

    await page.waitForURL((url) => url.pathname === "/calendar");
    await expect(page.getByRole("heading", { name: /^calendar$/i, level: 1 })).toBeVisible();
    await expect(page.getByRole("grid")).toBeVisible();
  });

  test("Insights is reachable through the production navigation", async ({ page }) => {
    await page.goto("/");
    await waitForApp(page);

    await page
      .getByRole("navigation", { name: navigation.main, exact: true })
      .getByRole("link", { name: navigation.insights, exact: true })
      .click();

    await page.waitForURL((url) => url.pathname === "/insights");
    await expect(
      page.getByRole("heading", { name: insightsSurface.title, level: 1 }),
    ).toBeVisible();
  });

  test("retired application routes do not revive legacy pages", async ({ page }) => {
    // /insights is live again (MVP step 3); the legacy /progress page stays retired.
    for (const retiredPath of ["/exercises", "/planner", "/sessions", "/progress"]) {
      await page.goto(retiredPath);
      await waitForApp(page);
      await expect(page).toHaveURL(/\/$/);
      await expect(page.getByRole("heading", { name: /^home$/i })).toBeVisible();
    }
  });
});
