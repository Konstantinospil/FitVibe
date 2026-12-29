// Test ownership: US-6.1 (#95, ADR-076). The file is downloaded from the real backend and opened.
const fs = require("node:fs");
const zlib = require("node:zlib");
const { test, expect } = require("./fixtures.cjs");
const { preparePage, waitForApp } = require("./server-helpers.cjs");
const { dataExport } = require("../../../apps/frontend/src/i18n/locales/en/settings.json");

const WIDTHS = [1280, 1024, 820, 390];

test.use({ athleteGroup: "data-export" });

/** The files of a ZIP archive, read from its central directory. */
function unzip(archive) {
  const [END, ENTRY] = [0x06054b50, 0x02014b50];
  const end = archive.lastIndexOf(Buffer.from([END & 0xff, 0x4b, 0x05, 0x06]));
  expect(archive.readUInt32LE(end)).toBe(END);
  const files = {};
  let at = archive.readUInt32LE(end + 16);
  for (let left = archive.readUInt16LE(end + 10); left > 0; left -= 1) {
    expect(archive.readUInt32LE(at)).toBe(ENTRY);
    const nameLength = archive.readUInt16LE(at + 28);
    const name = archive.toString("utf8", at + 46, at + 46 + nameLength);
    const local = archive.readUInt32LE(at + 42);
    const start = local + 30 + archive.readUInt16LE(local + 26) + archive.readUInt16LE(local + 28);
    const data = archive.subarray(start, start + archive.readUInt32LE(at + 20));
    files[name] = archive.readUInt16LE(at + 10) === 0 ? data : zlib.inflateRawSync(data);
    at += 46 + nameLength + archive.readUInt16LE(at + 30) + archive.readUInt16LE(at + 32);
  }
  return files;
}

test("an athlete downloads all their data in Settings (US-6.1-AC03)", async ({
  page,
  athleteAccount,
}) => {
  await preparePage(page, { authenticated: true, account: athleteAccount });
  await page.goto("/settings");
  await waitForApp(page);
  const panel = page.locator(".training-panel").filter({
    has: page.getByRole("heading", { name: dataExport.title, exact: true }),
  });
  await expect(panel.getByText(dataExport.description)).toBeVisible();
  await expect(panel.getByRole("link", { name: dataExport.privacyLink })).toHaveAttribute(
    "href",
    "/privacy",
  );
  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height: 900 });
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
    ).toBeLessThanOrEqual(0);
  }

  const response = page.waitForResponse((answer) => answer.url().endsWith("/users/me/export"));
  const download = page.waitForEvent("download");
  await panel.getByRole("button", { name: dataExport.download, exact: true }).click();
  expect((await response).headers()["cache-control"]).toContain("no-store");
  const file = await download;
  expect(file.suggestedFilename()).toBe("fitvibe_user_export.zip");

  const files = unzip(fs.readFileSync(await file.path()));
  const data = JSON.parse(files["user_data.json"].toString("utf8"));
  expect(data.contacts.map(({ value }) => value)).toContain(athleteAccount.email);
  expect(data.meta.privacyPolicyUrl).toMatch(/\/privacy$/);
  expect(data.account.signIns.length).toBeGreaterThan(0);
  expect(data.user).not.toHaveProperty("password_hash");
});
