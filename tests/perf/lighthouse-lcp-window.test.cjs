"use strict";
const assert = require("node:assert/strict");
const { test } = require("node:test");
const {
  LANTERN_SIGNIFICANT_TASK_MS,
  describeLcpWindow,
  describeSimulatedTail,
  formatLcpWindow,
  formatSimulatedTail,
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

test("lists the nodes that end last in the simulation, latest first", () => {
  // Node shapes of Lantern's graph: network nodes carry the request, CPU nodes the trace event.
  const network = (url) => ({ type: "network", request: { url } });
  const cpu = (durMicroseconds) => ({ type: "cpu", event: { dur: durMicroseconds } });
  const timings = new Map([
    [network(ORIGIN + "/settings?lhci=athlete"), { startTime: 0, endTime: 754 }],
    [network(ORIGIN + "/assets/js/common-D8dkcxPQ.js"), { startTime: 2461, endTime: 3067 }],
    [network(ORIGIN + "/api/v1/auth/2fa/status"), { startTime: 2908, endTime: 3064 }],
    [cpu(29_400), { startTime: 2969, endTime: 3027 }],
  ]);

  const tail = describeSimulatedTail(timings, 3);

  assert.deepEqual(
    tail.map((node) => node.label),
    ["/assets/js/common-D8dkcxPQ.js", "/api/v1/auth/2fa/status", "CPU task (observed 29 ms)"],
  );
  assert.equal(
    formatSimulatedTail(tail),
    "simulated tail (start-end): /assets/js/common-D8dkcxPQ.js 2461-3067, " +
      "/api/v1/auth/2fa/status 2908-3064, CPU task (observed 29 ms) 2969-3027",
  );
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
