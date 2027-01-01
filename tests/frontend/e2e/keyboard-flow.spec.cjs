const { test, expect } = require("./fixtures.cjs");
const {
  preparePage,
  waitForApp,
  emailInput,
  passwordInput,
  confirmPasswordInput,
  displayNameInput,
  readRegistrationLinkToken,
} = require("./server-helpers.cjs");

async function focusByTab(page, locator, maxTabs = 50) {
  await locator.waitFor({ state: "visible" });
  for (let i = 0; i < maxTabs; i += 1) {
    if (await locator.evaluate((element) => element === document.activeElement)) return;
    await page.keyboard.press("Tab");
  }
  throw new Error("Unable to focus locator via keyboard navigation.");
}

test.describe("Keyboard-only flows on active surfaces", () => {
  test("user can complete real login with keyboard navigation", async ({
    page,
    athleteAccount,
  }) => {
    await preparePage(page);
    await page.goto("/login");
    await waitForApp(page);
    await focusByTab(page, emailInput(page));
    await page.keyboard.type(athleteAccount.email);
    await focusByTab(page, passwordInput(page));
    await page.keyboard.type(athleteAccount.password);
    await focusByTab(page, page.getByRole("button", { name: /sign in/i }));

    const loginResponse = page.waitForResponse(
      (response) =>
        response.url().includes("/api/v1/auth/login") && response.request().method() === "POST",
    );
    await page.keyboard.press("Enter");
    expect((await loginResponse).ok()).toBeTruthy();

    await page.waitForURL((url) => url.pathname === "/");
    await expect(page.getByRole("heading", { name: /^home$/i })).toBeVisible();
  });

  test("user can register with keyboard-accessible controls against the real server", async ({
    page,
  }, testInfo) => {
    await preparePage(page);

    const suffix = `${testInfo.workerIndex}-${testInfo.retry}`;
    const email = `keyboard.e2e.${suffix}@fitvibe.test`;
    const username = `keyboard.e2e.${suffix}`;
    const password = "SuperSecure123!";

    // Step 1 (ADR-039): the address only.
    await page.goto("/register");
    await waitForApp(page);
    await focusByTab(page, emailInput(page));
    await page.keyboard.type(email);
    const requestedAt = Date.now() - 1000;
    await focusByTab(page, page.getByRole("button", { name: /continue/i }));
    const startResponse = page.waitForResponse(
      (response) =>
        new URL(response.url()).pathname === "/api/v1/auth/register" &&
        response.request().method() === "POST",
    );
    await page.keyboard.press("Enter");
    expect((await startResponse).status()).toBe(202);
    await expect(page.getByRole("heading", { name: /check your email/i })).toBeVisible();

    // Step 2: the emailed link opens the profile form.
    const token = await readRegistrationLinkToken(page.context().request, email, {
      notBefore: requestedAt,
    });
    await page.goto(`/register/complete?token=${encodeURIComponent(token)}`);
    await waitForApp(page);
    await expect(emailInput(page)).toHaveValue(email);
    await focusByTab(page, displayNameInput(page));
    await page.keyboard.type("Jamie Carter");
    const units = page.getByRole("combobox", { name: /^units$/i });
    await focusByTab(page, units);
    await page.keyboard.press("End");
    await expect(units).toHaveValue("imperial");
    await focusByTab(page, page.getByRole("spinbutton", { name: /weight/i }));
    await page.keyboard.type("165");
    const birthDate = page.getByLabel(/date of birth/i);
    await focusByTab(page, birthDate);
    await birthDate.fill("2000-01-15");
    const gender = page.getByRole("combobox", { name: /^gender$/i });
    await expect.poll(async () => gender.locator("option").count()).toBeGreaterThan(1);
    await focusByTab(page, gender);
    await page.keyboard.press("End");
    await expect(gender).not.toHaveValue("");
    const activity = page.getByRole("combobox", { name: /current activity intensity/i });
    await expect.poll(async () => activity.locator("option").count()).toBeGreaterThan(1);
    await focusByTab(page, activity);
    await page.keyboard.press("End");
    await expect(activity).not.toHaveValue("");
    await page.locator("form input[name='username']").fill(username);
    await focusByTab(page, passwordInput(page));
    await page.keyboard.type(password);
    await focusByTab(page, confirmPasswordInput(page));
    await page.keyboard.type(password);

    const legalCheckboxes = page.getByRole("checkbox");
    for (let index = 0; index < 2; index += 1) {
      await focusByTab(page, legalCheckboxes.nth(index));
      await page.keyboard.press("Space");
      await expect(legalCheckboxes.nth(index)).toBeChecked();
    }

    await focusByTab(page, page.getByRole("button", { name: /create account/i }));
    const completionResponse = page.waitForResponse(
      (response) =>
        new URL(response.url()).pathname === "/api/v1/auth/register/complete" &&
        response.request().method() === "POST",
    );
    await page.keyboard.press("Enter");

    expect((await completionResponse).status()).toBe(201);
    await expect(page.getByRole("heading", { name: /your account is ready/i })).toBeVisible();
  });

  test("current application navigation is keyboard reachable with a real session", async ({
    page,
    athleteAccount,
  }) => {
    await preparePage(page, { authenticated: true, account: athleteAccount });
    await page.goto("/");
    await waitForApp(page);
    await expect(page.getByRole("heading", { name: /^home$/i })).toBeVisible();

    const calendar = page.getByRole("link", { name: /^calendar$/i });
    await focusByTab(page, calendar);
    await page.keyboard.press("Enter");
    await page.waitForURL((url) => url.pathname === "/calendar");
    await expect(page.getByRole("heading", { name: /^calendar$/i, level: 1 })).toBeVisible();

    const library = page.getByRole("link", { name: /^library$/i });
    await focusByTab(page, library);
    await page.keyboard.press("Enter");
    await page.waitForURL((url) => url.pathname === "/library");
    await expect(page.getByRole("heading", { name: /^library$/i, level: 1 })).toBeVisible();
  });
});
