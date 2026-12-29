/** A JSON answer for `route.fulfill`. */
const json = (body, status = 200) => ({
  status,
  headers: { "content-type": "application/json" },
  body: JSON.stringify(body),
});

/** Answers the calls every signed-in backoffice page makes. */
async function mockAdminSession(page, role = "admin") {
  await page.addInitScript(() => window.localStorage.setItem("fitvibe:language", "en"));
  await page.route("**/api/v1/csrf-token", (route) =>
    route.fulfill(json({ csrfToken: "backoffice-test-csrf" })),
  );
  await page.route("**/api/v1/users/me", (route) =>
    route.fulfill(
      json({
        id: "admin-1",
        username: "admin",
        displayName: "Admin",
        primaryEmail: "admin@fitvibe.test",
        role,
      }),
    ),
  );
}

module.exports = { json, mockAdminSession };
