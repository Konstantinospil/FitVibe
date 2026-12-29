// Test ownership: #291, #292, #293 (Journal, fasting and calendar marks, FR-018).
// Everything runs against the real backend and is read back after a reload.
const { test, expect } = require("./fixtures.cjs");
const {
  createFirstLoginAccount,
  ensureEssentialCookieConsent,
  ensureSeededOnboardingComplete,
  ensureTrackingConsent,
  preparePage,
  waitForApp,
} = require("./server-helpers.cjs");
const { DAY_MS, dayKey, openCalendar } = require("./schedule-helpers.cjs");
const {
  calendarSurface,
  common,
  fasting,
  homeSurface,
  journal,
  measurements,
  weightImport,
} = require("../../../apps/frontend/src/i18n/locales/en/common.json");

const progressPhotos = require("../../../apps/frontend/src/i18n/locales/en/progressPhotos.json");
const { dataExport } = require("../../../apps/frontend/src/i18n/locales/en/settings.json");
const trackingConsent = require("../../../apps/frontend/src/i18n/locales/en/trackingConsent.json");

const { marks } = calendarSurface;
const MINOR_AGE_YEARS = 16;
// A 2 × 2 PNG; the server re-encodes it as JPEG.
const PHOTO = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAEklEQVR4nGMQqTghUnGCAUIBACJuBVHN4L5xAAAAAElFTkSuQmCC",
  "base64",
);
const startsWith = (template) => new RegExp(`^${template.split("{{")[0]}`);
const daysAgo = (days) => dayKey(new Date(Date.now() - days * DAY_MS));

test.use({ timezoneId: "UTC", athleteGroup: "daily-tracking" });

const button = (scope, name) => scope.getByRole("button", { name, exact: true });
// By role: the text of a wrapped select's label includes its options.
const choice = (scope, name) => scope.getByRole("combobox", { name, exact: true });
const panel = (page, title) =>
  page
    .locator(".training-panel")
    .filter({ has: page.getByRole("heading", { name: title, exact: true }) });

async function openJournal(page, day) {
  await page.goto(day ? `/journal?date=${day}` : "/journal");
  await waitForApp(page);
  await expect(page.getByRole("heading", { level: 1, name: journal.title })).toBeVisible();
}

async function saveMood(page, mood) {
  await choice(page, journal.fields.mood).selectOption(String(mood));
  await button(page, journal.save).click();
  await expect(page.getByText(journal.saved, { exact: true })).toBeVisible();
}

const expectNoSidewaysScroll = async (page) =>
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    ),
  ).toBe(0);

test.describe("Daily tracking", () => {
  test.describe("for an adult", () => {
    test.beforeEach(async ({ page, athleteAccount }) => {
      await preparePage(page, { authenticated: true, account: athleteAccount });
      await ensureTrackingConsent(page);
    });

    test("keep a Journal from Home and read it back (US-25.1-AC01)", async ({ page }) => {
      await page.goto("/");
      await waitForApp(page);
      await button(page, homeSurface.actions.journal).click();
      await expect(page).toHaveURL(/\/journal$/);
      await saveMood(page, 4);

      await page.reload();
      await expect(choice(page, journal.fields.mood)).toHaveValue("4");
      await expect(choice(page, journal.fields.stress)).toHaveValue("");

      await button(page, calendarSurface.navigation.previousDay).click();
      await expect(page).toHaveURL(new RegExp(`date=${daysAgo(1)}$`));
      await expect(choice(page, journal.fields.mood)).toHaveValue("");
    });

    test("import weight once, whatever the number of tries (US-25.2)", async ({ page }) => {
      const day = daysAgo(3);
      const file = {
        name: "weight.csv",
        mimeType: "text/csv",
        buffer: Buffer.from(`date,weight\n${day},81.5\n${daysAgo(-3)},80\n`),
      };
      await openJournal(page, day);
      const importWeight = button(page, weightImport.title);
      const dialog = page.getByRole("dialog", { name: weightImport.title });
      const check = async () => {
        await importWeight.click();
        await button(dialog, weightImport.file).setInputFiles(file);
        await button(dialog, weightImport.check).click();
      };

      await check();
      await expect(dialog.getByText(/^To import: 1\. .*With errors: 1\.$/)).toBeVisible();
      await expect(
        dialog.getByText(`Line 3: ${weightImport.reasons.future_date}`, { exact: true }),
      ).toBeVisible();
      await button(dialog, "Import (1)").click();
      await expect(dialog.getByText(/^Imported: 1\./)).toBeVisible();
      await dialog.locator("form").getByRole("button", { name: common.close }).click();
      await expect(panel(page, measurements.title).getByText(/^81\.5 kg on /)).toBeVisible();

      await check();
      await expect(dialog.getByText(/^To import: 0\. Already recorded: 1\./)).toBeVisible();
      await expect(button(dialog, "Import (0)")).toBeDisabled();
    });

    test("add, open and delete a progress photo of a day (US-25.6-AC02)", async ({ page }) => {
      const day = daysAgo(2);
      await openJournal(page, day);
      const photos = panel(page, measurements.title);
      await expect(photos.getByText(progressPhotos.emptyDay)).toBeVisible();
      await button(photos, progressPhotos.add).click();
      const form = page.getByRole("dialog", { name: progressPhotos.add });
      await expect(form.getByLabel(progressPhotos.day)).toHaveValue(day);
      await form
        .locator('input[type="file"]')
        .setInputFiles({ name: "me.png", mimeType: "image/png", buffer: PHOTO });
      await expect(form.getByAltText(progressPhotos.previewAlt)).toBeVisible();
      await button(form, progressPhotos.save).click();
      await expect(form).toBeHidden();

      const thumbnail = photos.getByRole("button", { name: startsWith(progressPhotos.open) });
      await expect(thumbnail).toHaveCount(1);
      // It really loads, not only its address.
      await expect
        .poll(() => thumbnail.locator("img").evaluate((image) => image.naturalWidth))
        .toBeGreaterThan(0);
      await expectNoSidewaysScroll(page);

      await page.goto("/settings");
      await waitForApp(page);
      await expect(thumbnail).toHaveCount(1);
      await thumbnail.click();
      await button(page, progressPhotos.delete).click();
      await button(page, progressPhotos.delete).click();
      await expect(photos.getByText(progressPhotos.empty)).toBeVisible();
    });

    test("a fast goes on after a reload until it is ended (US-25.3-AC01)", async ({ page }) => {
      await openJournal(page);
      const fasts = panel(page, fasting.title);
      await expect(fasts.getByText(fasting.healthNote)).toBeVisible();
      await button(fasts, fasting.start).click();
      await expect(fasts.getByText(fasting.running, { exact: true })).toBeVisible();

      await page.reload();
      await expect(fasts.getByText(fasting.running, { exact: true })).toBeVisible();
      await button(fasts, fasting.end).click();
      await expect(button(fasts, fasting.start)).toBeVisible();
      await expect(fasts.getByRole("button", { name: /^Correct times: / })).toHaveCount(1);
    });

    test("mark the month by mood and open a day (US-25.4)", async ({ page }) => {
      await page.setViewportSize({ width: 320, height: 800 });
      const day = daysAgo(0);
      await openJournal(page, day);
      await saveMood(page, 1);

      await openCalendar(page);
      await choice(page, marks.label).selectOption("mood");
      const low = marks.mood.replace("{{value}}", journal.scales.mood[1]);
      const cell = page.getByRole("button", { name: new RegExp(`, ${low}$`) });
      await expect(cell).toContainText("1");
      await expect(page.getByText(marks.legend.mood)).toBeVisible();
      await expectNoSidewaysScroll(page);

      await cell.press("Enter");
      await expect(
        page.getByText(`${journal.fields.mood}: ${journal.scales.mood[1]}`, { exact: true }),
      ).toBeVisible();
      await button(page, marks.openJournal).click();
      await expect(page).toHaveURL(new RegExp(`/journal\\?date=${day}$`));
      await expect(choice(page, journal.fields.mood)).toHaveValue("1");
      await expectNoSidewaysScroll(page);
    });
  });

  test("a minor gets a Journal without fasting (US-25.3-AC02)", async ({ page }, testInfo) => {
    const now = new Date();
    const dateOfBirth = `${now.getUTCFullYear() - MINOR_AGE_YEARS}-01-01`;
    await createFirstLoginAccount(page, testInfo, { dateOfBirth });
    await ensureSeededOnboardingComplete(page);
    await ensureEssentialCookieConsent(page);

    // Consent is open from 13 (US-25.5-AC04), fasting is not.
    await openJournal(page);
    await button(page, trackingConsent.agree).click();
    await expect(choice(page, journal.fields.mood)).toBeVisible();
    // Fasting would come after the measurements; its own request would be refused, and the
    // fixture fails the test for any refused request.
    await expect(button(page, measurements.choose)).toBeVisible();
    await page.waitForLoadState("networkidle");
    await expect(page.getByRole("heading", { name: fasting.title, exact: true })).toHaveCount(0);
  });

  test("nothing is kept without consent, and withdrawing deletes it (US-25.5)", async ({
    page,
  }, testInfo) => {
    await createFirstLoginAccount(page, testInfo);
    await ensureSeededOnboardingComplete(page);
    await ensureEssentialCookieConsent(page);

    // Not agreeing: the question instead of the forms, and the rest of the app works.
    await openJournal(page);
    const question = panel(page, trackingConsent.title);
    await expect(question.getByText(trackingConsent.voluntary)).toBeVisible();
    await expect(choice(page, journal.fields.mood)).toHaveCount(0);
    await expect(button(page, measurements.choose)).toBeVisible();
    await expect(page.getByRole("heading", { name: fasting.title, exact: true })).toHaveCount(0);
    await openCalendar(page);

    await openJournal(page);
    await button(question, trackingConsent.agree).click();
    await saveMood(page, 5);

    await page.goto("/settings");
    await waitForApp(page);
    await button(page, trackingConsent.manage).click();
    const dialog = page.getByRole("dialog", { name: trackingConsent.title });
    const download = page.waitForEvent("download");
    await button(dialog, dataExport.download).click();
    expect((await download).suggestedFilename()).toBe("fitvibe_user_export.zip");
    await button(dialog, trackingConsent.withdraw).click();
    await expect(dialog.getByText(trackingConsent.withdrawn)).toBeVisible();

    // Agreeing again starts empty.
    await openJournal(page);
    await button(question, trackingConsent.agree).click();
    await expect(choice(page, journal.fields.mood)).toHaveValue("");
  });
});
