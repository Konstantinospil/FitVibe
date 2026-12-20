"use strict";
const assert = require("node:assert/strict");
const { test } = require("node:test");
const {
  LANTERN_SIGNIFICANT_TASK_MS,
  describeLcpWindow,
  describeCriticalChain,
  formatLcpWindow,
  formatCriticalChain,
  lcpBreachedPaths,
} = require("./lighthouse-lcp-window.cjs");
const { assertMedianRunBudgets } = require("./lighthouse-score-contract.cjs");
const { auditUrl } = require("./lighthouse-routes.cjs");

const ORIGIN = "http://127.0.0.1:4180";

// Shape of a Lighthouse 13 report of /settings: times in ms from navigation start.
function report({ lcp = 3020, observedLcp = 412, requests, tasks, url } = {}) {
  return {
    requestedUrl: url,
    audits: {
      "largest-contentful-paint": { numericValue: lcp },
      metrics: {
        details: {
          items: [
            { observedFirstContentfulPaint: 290, observedLargestContentfulPaint: observedLcp },
          ],
        },
      },
      "network-requests": {
        details: {
          items: requests ?? [
            {
              url: ORIGIN + "/assets/js/common-D8dkcxPQ.js",
              networkRequestTime: 220,
              networkEndTime: 238,
            },
            {
              url: ORIGIN + "/api/v1/users/me?fields=all",
              networkRequestTime: 364,
              networkEndTime: 392,
            },
            {
              url: ORIGIN + "/api/v1/users/me/privacy",
              networkRequestTime: 369,
              networkEndTime: 405,
            },
            { url: ORIGIN + "/api/v1/vibeforms/me", networkRequestTime: 370, networkEndTime: 431 },
            {
              url: ORIGIN + "/assets/fonts/inter.woff2",
              networkRequestTime: 300,
              networkEndTime: -1,
            },
            {
              url: "data:image/svg+xml;base64,PHN2ZyB4bWxucz0i",
              protocol: "data",
              networkRequestTime: 408,
              networkEndTime: 408,
            },
          ],
        },
      },
      "main-thread-tasks": {
        details: {
          items: tasks ?? [
            { startTime: 323, duration: 28 },
            { startTime: 400, duration: LANTERN_SIGNIFICANT_TASK_MS - 1 },
            { startTime: 413, duration: 40 },
          ],
        },
      },
    },
  };
}

test("lists what ended before the observed LCP, latest first, and the significant tasks", () => {
  const window = describeLcpWindow(report());

  assert.equal(window.observedLcp, 412);
  assert.equal(window.requestsEnded, 3);
  assert.equal(window.apiRequestsEnded, 2);
  assert.deepEqual(
    window.latestRequests.map((request) => request.path),
    ["/api/v1/users/me/privacy", "/api/v1/users/me", "/assets/js/common-D8dkcxPQ.js"],
  );
  assert.deepEqual(window.significantTasks, [{ start: 323, duration: 28 }]);
});

test("formats one line without query strings or origins", () => {
  const line = formatLcpWindow("/settings run 1", report());

  assert.match(line, /^\/settings run 1: simulated LCP 3020 ms; observed FCP 290, LCP 412 ms; /);
  assert.match(line, /3 requests ended before the observed LCP \(2 API\)/);
  assert.match(line, /latest: \/api\/v1\/users\/me\/privacy 369-405, \/api\/v1\/users\/me 364-392/);
  assert.match(line, /\(start\+duration\): 323\+28$/);
  assert.doesNotMatch(line, /fields=all|127\.0\.0\.1/);
});

test("says so when a report has no observed LCP", () => {
  const broken = report();
  delete broken.audits.metrics;

  assert.equal(describeLcpWindow(broken), null);
  assert.equal(formatLcpWindow("/log run 2", broken), "/log run 2: no observed LCP in the report");
});

test("walks the simulated critical chain back and names what held the connections", () => {
  // Node shapes of Lantern's graph: network nodes carry the request, CPU nodes the
  // trace event, and every node its dependencies.
  const node = (fields, dependencies = []) => ({ ...fields, getDependencies: () => dependencies });
  const document = node({ type: "network", request: { url: ORIGIN + "/settings?lhci=athlete" } });
  const main = node({ type: "network", request: { url: ORIGIN + "/assets/js/main-Doc28j50.js" } }, [
    document,
  ]);
  const evaluate = node({ type: "cpu", event: { dur: 62_400 } }, [main]);
  const common = node(
    { type: "network", request: { url: ORIGIN + "/assets/js/common-D8dkcxPQ.js" } },
    [evaluate],
  );
  const picker = node(
    { type: "network", request: { url: ORIGIN + "/assets/js/ImageFilePicker-NF5hoT7j.js" } },
    [evaluate],
  );
  const framework = node(
    { type: "network", request: { url: ORIGIN + "/assets/js/api-CXneYNTR.js" } },
    [document],
  );
  const timings = new Map([
    [document, { startTime: 0, endTime: 755 }],
    [main, { startTime: 1606, endTime: 1911 }],
    [framework, { startTime: 838, endTime: 2492 }],
    [evaluate, { startTime: 1911, endTime: 2160 }],
    [picker, { startTime: 2160, endTime: 2315 }],
    [common, { startTime: 2465, endTime: 3069 }],
  ]);

  const { chain, busy } = describeCriticalChain(timings);

  assert.deepEqual(
    chain.map((link) => [link.label, Math.round(link.wait)]),
    [
      ["/assets/js/common-D8dkcxPQ.js", 305],
      ["CPU task (observed 62 ms)", 0],
      ["/assets/js/main-Doc28j50.js", 851],
      ["/settings", 0],
    ],
  );
  assert.deepEqual(
    busy.map((request) => request.label),
    ["/assets/js/api-CXneYNTR.js", "/assets/js/ImageFilePicker-NF5hoT7j.js"],
  );
  assert.equal(
    formatCriticalChain({ chain, busy }),
    "simulated critical chain (start-end): /assets/js/common-D8dkcxPQ.js 2465-3069 (waited 305)" +
      " <- CPU task (observed 62 ms) 1911-2160 <- /assets/js/main-Doc28j50.js 1606-1911 (waited 851)" +
      " <- /settings 0-755; in flight when /assets/js/common-D8dkcxPQ.js was ready:" +
      " /assets/js/api-CXneYNTR.js 838-2492, /assets/js/ImageFilePicker-NF5hoT7j.js 2160-2315",
  );
});

test("describes an empty simulation without failing", () => {
  assert.deepEqual(describeCriticalChain(new Map()), { chain: [], busy: [] });
});

test("finds the LCP breaches in the median budget check's own messages", () => {
  const paths = ["/", "/settings"];
  const reports = paths.flatMap((pathname) =>
    [3048, 3015, 3014, 3026].map((lcp) =>
      report({
        lcp: pathname === "/settings" ? lcp : 2890,
        url: auditUrl({ mode: "athlete", path: pathname }, ORIGIN),
      }),
    ),
  );
  const errors = assertMedianRunBudgets(
    reports,
    paths,
    ORIGIN,
    {
      "largest-contentful-paint": ["error", { maxNumericValue: 3000, aggregationMethod: "median" }],
    },
    4,
  );

  assert.equal(errors.length, 1);
  assert.deepEqual(lcpBreachedPaths(errors, paths), ["/settings"]);
  assert.deepEqual(
    lcpBreachedPaths(["/: categories:performance median 0.8 is below 0.9"], paths),
    [],
  );
});
