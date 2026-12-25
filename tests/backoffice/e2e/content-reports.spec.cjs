const { test, expect } = require("@playwright/test");
const { json, mockAdminSession } = require("./admin-session.cjs");

const PAGE_SIZE = 20;

const report = (number, status = "pending") => ({
  id: `report-${number}`,
  reporterUsername: "reporter",
  feedItemId: `item-${number}`,
  commentId: null,
  reason: "spam",
  details: `Details ${number}`,
  status,
  createdAt: "2026-12-20T10:00:00.000Z",
  contentPreview: `Reported session ${number}`,
  contentAuthor: "author",
});

/** The queue as `GET /admin/reports` answers it (US-3.7-AC02). */
async function mockQueue(page, reports) {
  await page.route(/\/api\/v1\/admin\/reports(\?.*)?$/, (route) => {
    const query = new URL(route.request().url()).searchParams;
    const [status, limit, offset] = [
      query.get("status"),
      Number(query.get("limit")),
      Number(query.get("offset")),
    ];
    const matching = reports.filter((item) => status === "all" || item.status === status);
    return route.fulfill(
      json({
        data: matching.slice(offset, offset + limit),
        total: matching.length,
        limit,
        offset,
      }),
    );
  });
  await page.route(/\/api\/v1\/admin\/reports\/[^/]+\/moderate$/, (route) => {
    const id = route.request().url().split("/").at(-2);
    reports.find((item) => item.id === id).status = "dismissed";
    return route.fulfill(json({ success: true, message: "Report dismissed successfully" }));
  });
}

test.describe("Moderation queue", () => {
  test.beforeEach(({ page }) => mockAdminSession(page));

  test("shows pending reports page by page", async ({ page }) => {
    await mockQueue(
      page,
      Array.from({ length: PAGE_SIZE + 1 }, (_, index) => report(index + 1)),
    );
    await page.goto("/admin/reports");

    await expect(page.getByRole("heading", { name: /^Reported session/ })).toHaveCount(PAGE_SIZE);
    await expect(page.getByText("Page 1 of 2")).toBeVisible();
    await page.getByRole("button", { name: "Next" }).click();

    await expect(page.getByRole("heading", { name: "Reported session 21" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Next" })).toBeDisabled();
  });

  test("dismisses a report and offers no action on resolved ones", async ({ page }) => {
    await mockQueue(page, [report(1), report(2)]);
    page.on("dialog", (dialog) => dialog.accept());
    await page.goto("/admin/reports");

    await page.getByRole("button", { name: "Dismiss", exact: true }).first().click();
    await expect(page.getByRole("heading", { name: "Reported session 1" })).toBeHidden();
    await expect(page.getByRole("heading", { name: "Reported session 2" })).toBeVisible();

    await page.getByRole("button", { name: "Dismissed", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Reported session 1" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Hide", exact: true })).toHaveCount(0);
  });
});
