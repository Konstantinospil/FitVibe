const path = require("node:path");
const { defineConfig } = require("@playwright/test");

const root = path.resolve(__dirname, "../../..");

/** Both apps with the real backend. CI starts them in the first E2E shard. */
module.exports = defineConfig({
  testDir: __dirname,
  timeout: 90_000,
  expect: { timeout: 10_000 },
  // The test publishes a document, so a second try would start from another state.
  retries: 0,
  workers: 1,
  use: {
    headless: true,
    screenshot: "only-on-failure",
    trace: "retain-on-failure",
  },
  outputDir: path.join(root, "test-results/backoffice-real"),
  reporter: [["line"]],
});
