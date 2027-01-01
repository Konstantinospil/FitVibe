/** The Legal page for legal officers (ADR-080, US-19.4). */
const { test, expect } = require("@playwright/test");
const { json, mockAdminSession } = require("./admin-session.cjs");
const text = require("../../../apps/backoffice/src/i18n/en.json");

const PARAMETERS = [
  {
    key: "min_account_age_years",
    kind: "years",
    group: "age",
    token: "minAgeYears",
    min: 13,
    max: 18,
    value: 13,
  },
  {
    key: "tracking_consent_age_years",
    kind: "years",
    group: "age",
    token: "trackingConsentAgeYears",
    min: 13,
    max: 18,
    value: 13,
  },
  {
    key: "backup_erasure_days",
    kind: "days",
    group: "retention",
    token: "backupErasurePeriod",
    min: 1,
    max: 365,
    value: 14,
  },
  {
    key: "legal_email",
    kind: "email",
    group: "operator",
    token: "legalEmail",
    maxLength: 254,
    value: "legal@fitvibe.test",
  },
];
const PLANNED = {
  changeId: "change-1",
  key: "backup_erasure_days",
  value: 30,
  effectiveAt: "2027-02-01T00:00:00.000Z",
  createdAt: "2026-12-29T10:00:00.000Z",
  createdBy: "officer",
  reason: "Advice of 29 December",
  status: "scheduled",
};
const PASSAGE = {
  path: "section1.items.0",
  value: "You must be at least {{minAgeYears}} years old.",
};
const fixed = { canAdd: [], canMoveUp: false, canMoveDown: false, canRemove: false };
/** A draft as the server answers it, with a text that is still missing in German. */
const DRAFT = {
  revision: 4,
  canUndo: true,
  missing: { de: 1 },
  nodes: [
    { ...fixed, path: "title", kind: "title", value: "Terms", canAdd: ["paragraph", "section"] },
    {
      ...fixed,
      path: "section1",
      kind: "section",
      canAdd: ["section"],
      canMoveDown: true,
      canRemove: true,
      children: [
        {
          ...fixed,
          path: "section1.title",
          kind: "heading",
          value: "1. Eligibility",
          canAdd: ["paragraph", "list"],
        },
        {
          ...fixed,
          path: "section1.items",
          kind: "list",
          canAdd: ["paragraph", "list"],
          canRemove: true,
          children: [
            { ...fixed, ...PASSAGE, kind: "item", canAdd: ["item"], canMoveDown: true },
            { ...fixed, path: "section1.items.1", kind: "item", value: "", canRemove: true },
          ],
        },
      ],
    },
    {
      ...fixed,
      path: "dialog",
      kind: "dialog",
      children: [
        { ...fixed, path: "dialog.actions.acceptAll", kind: "dialogText", value: "Accept All" },
      ],
    },
  ],
};
const part = (kind, number) => text[`legal.part.${kind}`].replace("{number}", number);
const PASSAGE_LABEL = [part("section", 1), part("list", 1), part("item", 1)].join(" · ");

async function openLegal(page, role = "legal_officer") {
  const requests = [];
  page.on("request", (request) => requests.push(new URL(request.url()).pathname));
  await mockAdminSession(page, role);
  await page.route("**/api/v1/admin/**", (route) => route.fulfill(json({}, 403)));
  await page.route("**/api/v1/legal/parameters", (route) =>
    route.fulfill(json({ parameters: PARAMETERS, changes: [PLANNED] })),
  );
  await page.route("**/api/v1/legal/drafts", (route) =>
    route.fulfill(json({ unpublishedChanges: { terms: true, privacy: false, cookie: false } })),
  );
  await page.route("**/api/v1/legal/drafts/*/*", (route) =>
    route.request().method() === "PUT"
      ? route.fulfill({ status: 204 })
      : route.fulfill(json(DRAFT)),
  );
  await page.route("**/api/v1/legal/publications", (route) => route.fulfill(json({ data: [] })));
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1, name: text["legal.title"] })).toBeVisible();
  return requests;
}

const label = (key) => text[`legal.parameter.${key}`];
const code = (page) => page.getByRole("dialog").getByRole("textbox");

test("a legal officer sees only the Legal page", async ({ page }) => {
  const requests = await openLegal(page);
  await expect(page).toHaveURL(/\/legal$/);
  await expect(page.locator(".admin-nav-link")).toHaveCount(1);
  await page.goto("/users");
  await expect(page).toHaveURL(/\/legal$/);
  expect(requests.filter((path) => path.startsWith("/api/v1/admin"))).toEqual([]);
});

test("an administrator doesn't see the Legal page", async ({ page }) => {
  await mockAdminSession(page);
  await page.route("**/api/v1/translations**", (route) =>
    route.fulfill(json({ data: [], pagination: { total: 0, limit: 500, offset: 0 } })),
  );
  await page.goto("/legal");
  await expect(page).toHaveURL(/\/translations$/);
  await expect(page.locator('.admin-nav-link[href="/legal"]')).toHaveCount(0);
});

test("changes a value with a reason and a fresh code", async ({ page }) => {
  await openLegal(page);
  const save = page.getByRole("button", { name: text["legal.saveChange"] });
  await expect(save).toBeDisabled();
  await page.getByLabel(label("tracking_consent_age_years")).fill("16");
  await page.getByLabel(text["legal.reason"], { exact: true }).fill("Advice of 29 December");

  let sent;
  let refuse = true;
  await page.route("**/api/v1/legal/parameters/changes", (route) => {
    sent = route.request().postDataJSON();
    return refuse
      ? route.fulfill(json({ error: { code: "PARAMETER_CONFLICT" } }, 409))
      : route.fulfill(json({ changeId: "change-2" }, 201));
  });
  await save.click();
  await code(page).fill("123456");
  await page.getByRole("button", { name: text["mfa.confirm"] }).click();
  await expect(page.getByText(text["legal.error.PARAMETER_CONFLICT"])).toBeVisible();

  refuse = false;
  await save.click();
  await code(page).fill("654321");
  await page.getByRole("button", { name: text["mfa.confirm"] }).click();
  await expect(page.getByText(text["legal.changeSaved"])).toBeVisible();
  expect(sent).toEqual({
    changes: { tracking_consent_age_years: 16 },
    reason: "Advice of 29 December",
    totpCode: "654321",
  });
});

test("cancels a planned change", async ({ page }) => {
  await openLegal(page);
  let sent;
  await page.route("**/api/v1/legal/parameters/changes/change-1/cancel", (route) => {
    sent = route.request().postDataJSON();
    return route.fulfill({ status: 204 });
  });
  await page.getByRole("button", { name: text["legal.cancelChange"] }).click();
  await code(page).fill("123456");
  await page.getByRole("button", { name: text["mfa.confirm"] }).click();
  await expect(page.getByText(text["legal.changeCanceled"])).toBeVisible();
  expect(sent).toEqual({ totpCode: "123456" });
});

test("edits a passage in a list and says that a document waits for publication", async ({
  page,
}) => {
  await openLegal(page);
  await expect(page.getByRole("status").filter({ hasText: "Terms and Conditions" })).toBeVisible();
  await page.getByRole("button", { name: text["legal.section.texts"] }).click();
  const passage = page.getByLabel(PASSAGE_LABEL, { exact: true });
  await expect(passage).toHaveValue(PASSAGE.value);
  await passage.fill("Members are {{minAgeYears}} or older.");
  const [request] = await Promise.all([
    page.waitForRequest((candidate) => candidate.method() === "PUT"),
    page.getByRole("button", { name: text["legal.saveDraft"] }).click(),
  ]);
  expect(new URL(request.url()).pathname).toBe("/api/v1/legal/drafts/terms/en");
  expect(request.postDataJSON()).toEqual({
    path: PASSAGE.path,
    value: "Members are {{minAgeYears}} or older.",
    revision: DRAFT.revision,
  });
});

async function openTexts(page) {
  await openLegal(page);
  await page.getByRole("button", { name: text["legal.section.texts"] }).click();
  await expect(page.getByLabel(PASSAGE_LABEL, { exact: true })).toBeVisible();
}
const arrange = (page, label) =>
  page.getByText(text["legal.arrange"].replace("{part}", label), { exact: true }).click();
const action = (page, key, label) =>
  page.getByRole("button", { name: `${text[key]}: ${label}`, exact: true });

test("adds and moves parts, and goes on at their new place", async ({ page }) => {
  await openTexts(page);
  const sent = [];
  const places = ["section1.items.1", "section1.items.0"];
  await page.route("**/api/v1/legal/drafts/terms/structure", (route) => {
    sent.push(route.request().postDataJSON());
    return route.fulfill(json({ path: places[sent.length - 1] }));
  });
  await arrange(page, PASSAGE_LABEL);
  await action(page, "legal.add.item", PASSAGE_LABEL).click();
  const added = [part("section", 1), part("list", 1), part("item", 2)].join(" · ");
  await expect(page.getByLabel(added, { exact: true })).toBeFocused();
  await expect(page.getByLabel(added, { exact: true })).toHaveAttribute(
    "placeholder",
    text["legal.emptyText"],
  );
  await action(page, "legal.moveDown", PASSAGE_LABEL).click();
  await expect(page.getByLabel(PASSAGE_LABEL, { exact: true })).toBeFocused();
  const { revision } = DRAFT;
  expect(sent).toEqual([
    { action: "add", kind: "item", path: PASSAGE.path, revision },
    { action: "move", direction: "down", path: PASSAGE.path, revision },
  ]);
  // The list says which language still needs a text.
  await expect(page.getByRole("option", { name: "German (1 missing)" })).toBeAttached();
});

test("names the texts of the cookie dialog, which can't be moved", async ({ page }) => {
  await openTexts(page);
  const dialog = page.getByRole("region", { name: text["legal.part.dialog"] });
  await expect(dialog).toContainText(text["legal.dialogHelp"]);
  await expect(
    dialog.getByLabel(`${text["legal.part.dialog"]} · ${text["legal.dialog.actions.acceptAll"]}`, {
      exact: true,
    }),
  ).toHaveValue("Accept All");
  await expect(dialog.locator("details")).toHaveCount(0);
});

test("asks before it removes a part, and takes a change back", async ({ page }) => {
  await openTexts(page);
  let sent;
  await page.route("**/api/v1/legal/drafts/terms/*", (route) => {
    if (route.request().method() !== "POST") {
      return route.fallback();
    }
    sent = [new URL(route.request().url()).pathname, route.request().postDataJSON()];
    return route.fulfill(json({ path: "" }));
  });
  const section = part("section", 1);
  await arrange(page, section);
  await action(page, "legal.removePart", section).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText(section);
  await dialog.getByRole("button", { name: text["common.cancel"] }).click();
  await expect(dialog).toBeHidden();
  expect(sent).toBeUndefined();

  await action(page, "legal.removePart", section).click();
  await dialog.getByRole("button", { name: text["legal.removePart"] }).click();
  const undo = page.getByRole("button", { name: text["legal.undoChange"] });
  await expect(undo).toBeFocused();
  const { revision } = DRAFT;
  expect(sent).toEqual([
    "/api/v1/legal/drafts/terms/structure",
    { action: "remove", path: "section1", revision },
  ]);
  await undo.click();
  await expect.poll(() => sent).toEqual(["/api/v1/legal/drafts/terms/undo", { revision }]);
});

test("keeps the structure while a text isn't saved, and says when someone else was faster", async ({
  page,
}) => {
  await openTexts(page);
  const passage = page.getByLabel(PASSAGE_LABEL, { exact: true });
  await arrange(page, PASSAGE_LABEL);
  const add = action(page, "legal.add.item", PASSAGE_LABEL);
  await expect(add).toBeEnabled();
  await passage.fill("Members are 16.");
  await expect(add).toBeDisabled();
  await expect(page.getByText(text["legal.saveTextsFirst"])).toBeVisible();

  await page.route("**/api/v1/legal/drafts/terms/en", (route) =>
    route.request().method() === "PUT"
      ? route.fulfill(json({ error: { code: "LEGAL_DRAFT_CHANGED" } }, 409))
      : route.fallback(),
  );
  await page.getByRole("button", { name: text["legal.saveDraft"] }).click();
  await expect(page.getByText(text["legal.error.LEGAL_DRAFT_CHANGED"])).toBeVisible();
  await expect(passage).toHaveValue("Members are 16.");
  await page.getByRole("button", { name: text["common.cancel"] }).click();
  await expect(add).toBeEnabled();
});

test("names the language of a missing text when it can't publish", async ({ page }) => {
  await openLegal(page);
  await page.route("**/api/v1/legal/publications/terms", (route) =>
    route.fulfill(
      json({ error: { code: "LEGAL_TEXT_MISSING", details: { language: "de" } } }, 409),
    ),
  );
  await page.getByRole("button", { name: text["legal.section.publications"] }).click();
  await page.getByRole("button", { name: text["legal.publishSnapshot"] }).click();
  await expect(page.getByRole("alert")).toHaveText(
    text["legal.error.LEGAL_TEXT_MISSING"].replace("{language}", "German"),
  );
});

test("a superadmin finds an account and makes it a legal officer", async ({ page }) => {
  await mockAdminSession(page, "superadmin");
  await page.route("**/api/v1/admin/superadmin/privileges/admins", (route) =>
    route.fulfill(json({ users: [] })),
  );
  const account = { username: "nora", email: "nora@fitvibe.test", status: "active" };
  await page.route("**/api/v1/admin/users/search**", (route) =>
    route.fulfill(
      json({
        users: [
          { ...account, id: "user-1", roleCode: "athlete" },
          { ...account, id: "user-2", username: "norbert", roleCode: "admin" },
        ],
      }),
    ),
  );
  let sent;
  await page.route("**/api/v1/admin/superadmin/privileges/admins/user-1/role", (route) => {
    sent = route.request().postDataJSON();
    return route.fulfill({ status: 204 });
  });
  await page.goto("/superadmin/privileges");
  await page.getByLabel(text["privileges.findAccount"]).fill("nor");
  await page.getByRole("button", { name: text["privileges.find"], exact: true }).click();
  // Administrators are changed in the list above, not here.
  await expect(page.getByText("norbert")).toHaveCount(0);
  await page.getByRole("button", { name: text["privileges.makeLegalOfficer"] }).click();
  await page.getByLabel(text["privileges.justification"]).fill("Appointed as legal officer");
  await page.getByLabel(text["privileges.freshCode"]).fill("123456");
  await page.getByRole("button", { name: text["privileges.commit"] }).click();
  await expect(page.getByText(text["privileges.changed"])).toBeVisible();
  expect(sent).toEqual({
    role: "legal_officer",
    reason: "Appointed as legal officer",
    totpCode: "123456",
  });
});

for (const width of [1280, 820, 390]) {
  test(`fits a window of ${width} pixels`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await openLegal(page);
    for (const section of ["values", "texts", "publications"]) {
      await page.getByRole("button", { name: text[`legal.section.${section}`] }).click();
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(overflow, section).toBeLessThanOrEqual(0);
    }
  });
}
