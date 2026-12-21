"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { assertPublicMedianBudgets } = require("./lighthouse-public-budgets.cjs");
const { publicRoutes } = require("./lighthouse-routes.cjs");

const canonical = JSON.parse(fs.readFileSync(path.join(__dirname, "lighthouserc.ci.json"), "utf8"));
const config = canonical.ci.assert.assertions;
const scenarios = ["first-visit", "consented"];
const configuredRuns = canonical.ci.collect.numberOfRuns;
function goodReport() {
  return {
    categories: Object.fromEntries(
      ["performance", "accessibility", "best-practices", "seo"].map((name) => [name, { score: 1 }]),
    ),
    audits: {
      "largest-contentful-paint": { numericValue: 1800 },
      "cumulative-layout-shift": { numericValue: 0.02 },
      "resource-summary": {
        details: { items: [{ resourceType: "script", transferSize: 125000 }] },
      },
    },
  };
}
// Fixtures default to three runs so the outlier checks below stay explicit.
function rows(runCount = 3) {
  return scenarios.flatMap((scenario) =>
    publicRoutes.flatMap((pathname) =>
      Array.from({ length: runCount }, () => ({
        path: pathname,
        scenario,
        valid: true,
        report: goodReport(),
      })),
    ),
  );
}
test("public scenario budgets enforce all canonical median thresholds independently", () => {
  const configured = rows(configuredRuns);
  assert.equal(configured.length, scenarios.length * publicRoutes.length * configuredRuns);
  assert.deepEqual(
    assertPublicMedianBudgets(configured, publicRoutes, scenarios, config, configuredRuns),
    [],
  );
  const result = rows();
  // A single slow measurement is an outlier: the median of the three runs passes.
  result[1].report.audits["largest-contentful-paint"].numericValue = 3200;
  assert.deepEqual(assertPublicMedianBudgets(result, publicRoutes, scenarios, config, 3), []);
  // Two slow runs out of three fail, judged on the median run.
  result[2].report.audits["largest-contentful-paint"].numericValue = 3100;
  const errors = assertPublicMedianBudgets(result, publicRoutes, scenarios, config, 3);
  assert.match(
    errors.join("; "),
    /first-visit \/: largest-contentful-paint median 3100 exceeds 3000/,
  );
  assert.ok(!errors.some((text) => text.startsWith("consented ")));
});
test("missing/invalid measurements and median JavaScript transfer are blocking", () => {
  const result = rows();
  result.splice(0, 1);
  assert.match(
    assertPublicMedianBudgets(result, publicRoutes, scenarios, config, 3).join("; "),
    /expected 3 valid runs, got 2/,
  );

  const complete = rows();
  for (const run of complete.slice(0, 2)) {
    run.report.audits["resource-summary"].details.items[0].transferSize = 307201;
  }
  assert.match(
    assertPublicMedianBudgets(complete, publicRoutes, scenarios, config, 3).join("; "),
    /resource-summary:script.size median 307201 exceeds 307200/,
  );
  complete[0].report.audits["resource-summary"].details.items[0].transferSize = undefined;
  assert.match(
    assertPublicMedianBudgets(complete, publicRoutes, scenarios, config, 3).join("; "),
    /missing metric resource-summary:script.size/,
  );
});
test("median layout shift above 0.1 is blocking", () => {
  const result = rows();
  for (const run of result.slice(0, 2)) {
    run.report.audits["cumulative-layout-shift"].numericValue = 0.4;
  }
  assert.match(
    assertPublicMedianBudgets(result, publicRoutes, scenarios, config, 3).join("; "),
    /first-visit \/: cumulative-layout-shift median 0.4 exceeds 0.1/,
  );
  delete result[0].report.audits["cumulative-layout-shift"];
  assert.match(
    assertPublicMedianBudgets(result, publicRoutes, scenarios, config, 3).join("; "),
    /missing metric cumulative-layout-shift/,
  );
});
test("real public audit must observe the measured tab, collect both states and fail on breaches", () => {
  const source = fs.readFileSync(path.join(__dirname, "run-lighthouse-public-real.cjs"), "utf8");
  assert.match(
    source,
    /if \(technicalErrors\.length \|\| budgetErrors\.length\) process\.exitCode = 1;/,
  );
  assert.doesNotMatch(source, /Remain diagnostic/);
  assert.match(source, /const scenarios = \["first-visit", "consented"\]/);
  assert.match(source, /observeNavigation\(chrome\.context, target/);
  assert.match(source, /verifyPublicContent\(page, pathname, scenario\)/);
  assert.match(source, /persistRealBrowserConsent\(chrome\.context, origin\)/);
  assert.match(source, /await chrome\.clearCache\(\)/);
  assert.match(source, /assertScenarioCoverage\(records, publicRoutes, scenarios, expectedRuns\)/);
  assert.doesNotMatch(source, /spawnSync\("pnpm"/);
});
