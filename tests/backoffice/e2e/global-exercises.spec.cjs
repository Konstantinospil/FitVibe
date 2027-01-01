const { test, expect } = require("@playwright/test");
const { json, mockAdminSession } = require("./admin-session.cjs");

const exercise = (id, name) => ({
  id,
  name,
  measure: "repetition",
  main_vibe: "strength",
  second_vibe: "endurance",
  owner_id: null,
  main_body_part: "legs",
  auxiliary_body_part: null,
  equipment: ["barbell"],
  description_en: "Four seconds down.",
  distance_profile: null,
  archived_at: null,
});

/** `/exercises` as the API answers it (US-2.4); returns the write requests. */
async function mockCatalogue(page, exercises) {
  const writes = [];
  await page.route(/\/api\/v1\/exercises(\/[^?]+)?(\?.*)?$/, (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const id = url.pathname.split("/exercises/")[1];
    if (request.method() === "GET") {
      expect(url.searchParams.get("owner_id")).toBe("global");
      const search = (url.searchParams.get("q") ?? "").toLowerCase();
      const data = exercises.filter(
        (item) =>
          item.name.toLowerCase().includes(search) &&
          (!item.archived_at || url.searchParams.get("include_archived") === "true"),
      );
      return route.fulfill(json({ data, total: data.length, limit: 25, offset: 0 }));
    }
    const body = request.method() === "DELETE" ? null : request.postDataJSON();
    writes.push({ method: request.method(), id, body });
    if (request.method() === "POST") {
      if (exercises.some((item) => item.name === body.name)) {
        return route.fulfill(json({ error: { code: "EXERCISE_DUPLICATE" } }, 409));
      }
      exercises.push({ ...body, id: "created", archived_at: null });
      return route.fulfill(json(exercises.at(-1), 201));
    }
    const target = exercises.find((item) => item.id === id);
    if (request.method() === "DELETE") {
      target.archived_at = "2026-12-24T10:00:00.000Z";
      return route.fulfill({ status: 204 });
    }
    Object.assign(target, body);
    return route.fulfill(json(target));
  });
  return writes;
}

test.describe("Global exercises", () => {
  test.beforeEach(({ page }) => mockAdminSession(page));

  test("adds an exercise and explains a duplicate name", async ({ page }) => {
    const writes = await mockCatalogue(page, [exercise("squat", "Tempo Squat")]);
    await page.goto("/exercises");
    await expect(page.getByRole("rowheader", { name: "Tempo Squat" })).toBeVisible();

    const form = page.locator("form").filter({ has: page.getByRole("heading", { level: 2 }) });
    await form.getByLabel("Name").fill("Tempo Squat");
    await form.getByLabel("Type").selectOption("Repetitions");
    await form.getByLabel("Main Vibe").selectOption("Strength");
    await form.getByRole("button", { name: "Add exercise" }).click();
    await expect(form.getByRole("alert")).toHaveText(/already exists/);

    await form.getByLabel("Name").fill("Box Jump");
    await form.getByLabel("Add equipment").selectOption("Bench");
    await form.getByLabel("Add equipment").selectOption("Box or step");
    await form.getByRole("button", { name: "Remove Bench" }).click();
    await form.getByRole("button", { name: "Add exercise" }).click();
    await expect(page.getByRole("rowheader", { name: "Box Jump" })).toBeVisible();
    await expect(form.getByLabel("Name")).toHaveValue("");
    expect(writes.at(-1).body).toEqual({
      name: "Box Jump",
      measure: "repetition",
      main_vibe: "strength",
      second_vibe: null,
      main_body_part: null,
      auxiliary_body_part: null,
      equipment: ["box"],
      description_en: null,
      distance_profile: null,
      owner_id: null,
    });
  });

  test("edits with every stored value filled in", async ({ page }) => {
    const writes = await mockCatalogue(page, [exercise("squat", "Tempo Squat")]);
    await page.goto("/exercises");
    await page.getByRole("button", { name: "Edit Tempo Squat" }).click();

    await expect(page.getByRole("heading", { name: "Edit Tempo Squat" })).toBeFocused();
    await expect(page.getByLabel("Description", { exact: true })).toHaveValue("Four seconds down.");
    await expect(page.getByRole("button", { name: "Remove Barbell" })).toBeVisible();
    await expect(page.getByLabel("Second Vibe")).toHaveValue("endurance");
    // The second Vibe never repeats the main one.
    await page.getByLabel("Main Vibe").selectOption("Endurance");
    await page.getByRole("button", { name: "Save changes" }).click();

    await expect(page.getByText("Exercise saved.")).toBeVisible();
    expect(writes).toEqual([
      expect.objectContaining({
        method: "PUT",
        id: "squat",
        body: expect.objectContaining({
          name: "Tempo Squat",
          main_vibe: "endurance",
          second_vibe: null,
        }),
      }),
    ]);
  });

  test("searches, archives and shows archived exercises", async ({ page }) => {
    await mockCatalogue(page, [exercise("squat", "Tempo Squat"), exercise("row", "Cable Row")]);
    page.on("dialog", (dialog) => dialog.accept());
    await page.goto("/exercises");
    await page.getByLabel("Search by name or description").fill("squat");
    await page.getByRole("button", { name: "Search", exact: true }).click();
    await expect(page.getByRole("rowheader", { name: "Cable Row" })).toBeHidden();

    await page.getByRole("button", { name: "Archive Tempo Squat" }).click();
    await expect(page.getByText("Exercises found: 0")).toBeVisible();
    await page.getByText("Show archived exercises").click();
    await expect(page.getByRole("cell", { name: "Archived" })).toBeVisible();
  });

  test("fits a phone without sideways page scrolling", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await mockCatalogue(page, [exercise("squat", "Tempo Squat")]);
    await page.goto("/exercises");
    await expect(page.getByRole("rowheader", { name: "Tempo Squat" })).toBeVisible();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
      ),
    ).toBe(true);
  });
});
