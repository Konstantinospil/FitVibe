import { expect, test, type Page } from "@playwright/test";
import { gotoAuthenticated } from "../helpers/auth.js";
import { skipUnlessMatrix } from "../helpers/project.js";
import { capturePageScreenshot, prepareVisualPage } from "../helpers/capture.js";
import { mockCurrentUser } from "../helpers/mockApi.js";

// Test ownership: #558 (visual contracts), #734 (set-once date of birth in Settings).
// Two states of the profile panel's date of birth (US-24.1, ADR-056 §6): not set yet
// (editable, with its save action) and saved (read-only). The 2FA invitation is
// dismissed through the account state, so no modal covers the page.
type SettingsVisualState = { dateOfBirth: "missing" | "saved" };

const SAVED_DATE_OF_BIRTH = "1990-01-01";

async function dismissTwoFactorInvitation(page: Page) {
  await page.route("**/api/v1/auth/2fa/status", async (route) => {
    if (route.request().method() !== "GET") {
      return route.fallback();
    }
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        enabled: false,
        invitationDismissed: true,
        enabledAt: null,
        backupCodesRemaining: 0,
      }),
    });
  });
}

test.describe("Settings Page Visual Tests", () => {
  const states: SettingsVisualState[] = [{ dateOfBirth: "missing" }, { dateOfBirth: "saved" }];

  for (const state of states) {
    test(`settings — date of birth ${state.dateOfBirth}`, async ({ page }, testInfo) => {
      skipUnlessMatrix(testInfo, { viewports: ["xs", "sm", "md", "lg"] });
      await prepareVisualPage(page, testInfo, { authenticated: true });
      // Install the overrides after the default mocks and before navigation, so
      // they win and the first render already has them.
      await dismissTwoFactorInvitation(page);
      await mockCurrentUser(page, {
        profile: { dateOfBirth: state.dateOfBirth === "saved" ? SAVED_DATE_OF_BIRTH : null },
      });
      await gotoAuthenticated(page, "/settings");

      const main = page.locator('[data-component="page-shell"] [data-slot="page-shell-main"]');
      await expect(main.locator("h1")).toBeVisible();
      await expect(page.getByRole("dialog")).toHaveCount(0);
      const dateOfBirth = main.getByLabel("Date of birth", { exact: true });
      const save = main.getByRole("button", { name: "Save date of birth", exact: true });
      if (state.dateOfBirth === "saved") {
        await expect(dateOfBirth).toHaveValue(SAVED_DATE_OF_BIRTH);
        await expect(dateOfBirth).toHaveAttribute("readonly", "");
        await expect(save).toHaveCount(0);
      } else {
        await expect(dateOfBirth).toHaveValue("");
        await expect(dateOfBirth).not.toHaveAttribute("readonly", "");
        await expect(save).toBeVisible();
      }

      // Settings scrolls inside the page shell, so neither a full-page nor a
      // whole-panel capture reaches the field; capture its own block instead.
      const dateOfBirthBlock = main
        .locator('[data-component="form-stack"]')
        .filter({ has: page.getByLabel("Date of birth", { exact: true }) })
        .last();
      await dateOfBirthBlock.scrollIntoViewIfNeeded();
      await capturePageScreenshot(page, testInfo, `settings-date-of-birth-${state.dateOfBirth}`, {
        waitFor: "main h1",
        locator: dateOfBirthBlock,
      });
    });
  }

  test("settings — every switch toggles without moving the page shell", async ({
    page,
  }, testInfo) => {
    skipUnlessMatrix(testInfo, { themes: ["light"], viewports: ["xs", "lg"] });
    await prepareVisualPage(page, testInfo, { authenticated: true });
    await dismissTwoFactorInvitation(page);
    await gotoAuthenticated(page, "/settings");
    await expect(page.locator("main h1")).toBeVisible();

    const shell = page.locator('[data-component="page-shell"]');
    const shellTop = () => shell.evaluate((element) => element.getBoundingClientRect().top);
    // Necessary cookies are always on, so that switch is disabled. It also shows
    // that the cookie panel, the last one with switches, has loaded.
    const switches = page.locator('main [data-component="switch"]');
    await expect(switches.and(page.locator('[data-state="disabled"]'))).toHaveCount(1);

    for (const control of await switches.and(page.locator(':not([data-state="disabled"])')).all()) {
      const input = control.getByRole("switch");
      const checked = await input.isChecked();
      // Users press the label: the native input is visually hidden. Focusing it
      // must scroll the content viewport, never the document around the shell.
      await control.locator("label").click();
      await expect(input).toBeChecked({ checked: !checked });
      await expect(control.locator("label")).toBeInViewport();
      expect(await shellTop()).toBe(0);
    }
  });
});
