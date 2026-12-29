// Test ownership: #260 (US-21.2-AC01, US-21.2-AC02, US-21.3-AC02, US-21.3-AC03).
// Records a body measurement in Settings against the real backend, and checks that hiding
// the measurement keeps what was recorded.
const { test, expect } = require("./fixtures.cjs");
const { preparePage, waitForApp } = require("./server-helpers.cjs");
const { measurements } = require("../../../apps/frontend/src/i18n/locales/en/common.json");

const MEASUREMENT = "Waist circumference";
const UNIT = "cm";
const OUT_OF_RANGE = "5";
const RECORDED = "82";

test.use({ timezoneId: "UTC", athleteGroup: "measurements" });

test.describe("Measurements", () => {
  test.beforeEach(async ({ page, athleteAccount }) => {
    await preparePage(page, { authenticated: true, account: athleteAccount });
  });

  test("record a measurement, hide it and find its value again", async ({ page }) => {
    const recorded = page.getByText(new RegExp(`^${RECORDED} ${UNIT} on `));
    const add = page.getByRole("button", {
      name: measurements.addFor.replace("{{name}}", MEASUREMENT),
      exact: true,
    });
    const openSettings = async () => {
      await page.goto("/settings");
      await waitForApp(page);
    };
    const setShown = async (shown) => {
      await page.getByRole("button", { name: measurements.choose, exact: true }).click();
      const picker = page.getByRole("dialog", { name: measurements.choose });
      await picker.getByLabel(measurements.search, { exact: true }).fill(MEASUREMENT);
      const toggle = picker.getByRole("switch", { name: MEASUREMENT });
      // The drawn track covers the native input, so click the label as an athlete does.
      await picker.getByText(`${MEASUREMENT} (${UNIT})`, { exact: true }).click();
      await expect(toggle).toBeChecked({ checked: shown });
      await page.keyboard.press("Escape");
      await expect(picker).toBeHidden();
    };

    await openSettings();
    await add.click();
    const dialog = page.getByRole("dialog", { name: MEASUREMENT });
    const value = dialog.getByLabel(measurements.value.replace("{{unit}}", UNIT), { exact: true });
    const save = dialog.getByRole("button", { name: measurements.save, exact: true });
    await value.fill(OUT_OF_RANGE);
    await save.click();
    await expect(dialog.getByText(measurements.invalid.split("{{")[0])).toBeVisible();
    await value.fill(RECORDED);
    await save.click();
    await expect(dialog).toBeHidden();

    await openSettings();
    await expect(recorded).toBeVisible();

    await setShown(false);
    await expect(add).toBeHidden();
    await openSettings();
    await expect(
      page.getByRole("button", { name: measurements.choose, exact: true }),
    ).toBeVisible();
    await expect(add).toBeHidden();

    await setShown(true);
    await expect(recorded).toBeVisible();
  });
});
