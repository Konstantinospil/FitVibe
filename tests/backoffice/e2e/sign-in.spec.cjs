/** Signing in to the Backoffice, with and without a second factor. */
const { test, expect } = require("@playwright/test");
const { json } = require("./admin-session.cjs");
const texts = require("../../../apps/backoffice/src/i18n/en.json");

const PENDING = "6f1f5a52-3f0c-4c57-9d55-0c5f5b0b7a11";
const user = (role) => ({
  id: `${role}-1`,
  username: role,
  displayName: role,
  email: `${role}@fitvibe.test`,
  role,
});
const refusal = (code, status) => json({ error: { code, message: code } }, status);

/** `answers.login` and `answers.verify` are the server's answers, in order. */
async function openLogin(page, answers) {
  const sent = [];
  await page.addInitScript(() => window.localStorage.setItem("fitvibe:language", "en"));
  await page.route("**/api/v1/**", (route) => route.fulfill(json({})));
  await page.route("**/api/v1/csrf-token", (route) => route.fulfill(json({ csrfToken: "csrf" })));
  await page.route("**/api/v1/users/me", (route) => route.fulfill(refusal("UNAUTHENTICATED", 401)));
  await page.route("**/api/v1/auth/login", (route) => route.fulfill(answers.login.shift()));
  await page.route("**/api/v1/auth/login/verify-2fa", (route) => {
    sent.push(route.request().postDataJSON());
    return route.fulfill(answers.verify.shift());
  });
  await page.goto("/login");
  return sent;
}

async function enterPassword(page) {
  await page.getByLabel(texts["login.email"]).fill("admin@fitvibe.test");
  await page.getByLabel(texts["login.password"]).fill("a long passphrase");
  await page.getByRole("button", { name: texts["login.submit"], exact: true }).click();
}

const challenge = () => json({ requires2FA: true, pendingSessionId: PENDING });
const codeField = (page) => page.getByLabel(texts["login.code"]);
const verify = (page) => page.getByRole("button", { name: texts["login.verify"] });

test("an administrator without a second factor is signed in after the password", async ({
  page,
}) => {
  await openLogin(page, { login: [json({ requires2FA: false, user: user("admin") })], verify: [] });
  await enterPassword(page);
  await expect(page).not.toHaveURL(/\/login$/);
});

test("the second step takes an authenticator code, and a wrong one can be corrected", async ({
  page,
}) => {
  const sent = await openLogin(page, {
    login: [challenge()],
    verify: [refusal("AUTH_VERIFICATION_FAILED", 401), json({ user: user("superadmin") })],
  });
  await enterPassword(page);

  await expect(codeField(page)).toBeFocused();
  await expect(verify(page)).toBeDisabled();
  await codeField(page).fill("123 456");
  await verify(page).click();
  await expect(page.getByRole("alert")).toHaveText(texts["login.codeRefused"]);

  await codeField(page).fill("654321");
  await verify(page).click();
  await expect(page).not.toHaveURL(/\/login$/);
  expect(sent).toEqual([
    { pendingSessionId: PENDING, code: "123456" },
    { pendingSessionId: PENDING, code: "654321" },
  ]);
});

test("a backup code works, and someone who isn't an administrator stays out", async ({ page }) => {
  const sent = await openLogin(page, {
    login: [challenge()],
    verify: [json({ user: user("athlete") })],
  });
  await enterPassword(page);
  await codeField(page).fill("abcd-2345");
  await verify(page).click();
  await expect(page.getByRole("alert")).toHaveText(texts["login.accessDenied"]);
  await expect(page).toHaveURL(/\/login$/);
  expect(sent).toEqual([{ pendingSessionId: PENDING, code: "ABCD-2345" }]);
});

test("the way back asks for the password again", async ({ page }) => {
  await openLogin(page, { login: [challenge()], verify: [] });
  await enterPassword(page);
  await page.getByRole("button", { name: texts["login.startAgain"] }).click();
  await expect(page.getByLabel(texts["login.email"])).toHaveValue("admin@fitvibe.test");
  await expect(page.getByLabel(texts["login.password"])).toHaveValue("");
});

test("outdated terms are explained instead of a bare error code", async ({ page }) => {
  await openLogin(page, {
    login: [challenge()],
    verify: [refusal("TERMS_VERSION_OUTDATED", 403)],
  });
  await enterPassword(page);
  await codeField(page).fill("123456");
  await verify(page).click();
  await expect(page.getByRole("alert")).toHaveText(texts["login.termsOutdated"]);
});
