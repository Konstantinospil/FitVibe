"use strict";
/**
 * The observed window that Lantern simulates for a run's LCP, read from its report.
 *
 * Lantern's pessimistic LCP graph contains every request that ended before the
 * observed LCP paint and the significant main-thread tasks that started before it,
 * so a change in either moves the simulated LCP. When a route breaches its median
 * LCP budget, the runner logs this window for each run of that route, so the cause
 * shows in the CI log without downloading the report artifacts.
 */

// Lantern prunes shorter CPU tasks from its graph
// (SIGNIFICANT_DUR_THRESHOLD_MS in Lighthouse's PageDependencyGraph).
const LANTERN_SIGNIFICANT_TASK_MS = 10;
// The last requests to end before the paint are the ones a run gains or loses.
const LATEST_REQUESTS_SHOWN = 5;
const LCP_AUDIT = "largest-contentful-paint";

const isNumber = (value) => typeof value === "number" && Number.isFinite(value);

// Path only: the query string never reaches the log.
function requestPath(url) {
  try {
    return new URL(url).pathname;
  } catch {
    return "(unparsable URL)";
  }
}

function describeLcpWindow(report) {
  const metrics = report?.audits?.metrics?.details?.items?.[0];
  const observedLcp = metrics?.observedLargestContentfulPaint;
  if (!isNumber(observedLcp)) return null;

  const requests = report.audits["network-requests"]?.details?.items ?? [];
  // An unfinished request has a negative end time (as Lantern treats it).
  const ended = requests
    .filter(
      (request) =>
        request.finished !== false &&
        isNumber(request.networkEndTime) &&
        request.networkEndTime >= 0 &&
        request.networkEndTime <= observedLcp,
    )
    .sort((a, b) => b.networkEndTime - a.networkEndTime);
  const tasks = (report.audits["main-thread-tasks"]?.details?.items ?? []).filter(
    (task) =>
      isNumber(task.startTime) &&
      isNumber(task.duration) &&
      task.startTime <= observedLcp &&
      task.duration >= LANTERN_SIGNIFICANT_TASK_MS,
  );

  return {
    simulatedLcp: report.audits[LCP_AUDIT]?.numericValue,
    observedLcp,
    observedFcp: metrics.observedFirstContentfulPaint,
    requestsEnded: ended.length,
    apiRequestsEnded: ended.filter((request) => requestPath(request.url).startsWith("/api/"))
      .length,
    latestRequests: ended.slice(0, LATEST_REQUESTS_SHOWN).map((request) => ({
      path: requestPath(request.url),
      start: request.networkRequestTime,
      end: request.networkEndTime,
    })),
    significantTasks: tasks.map((task) => ({ start: task.startTime, duration: task.duration })),
  };
}

const ms = (value) => (isNumber(value) ? String(Math.round(value)) : "?");

function formatLcpWindow(label, report) {
  const window = describeLcpWindow(report);
  if (!window) return label + ": no observed LCP in the report";
  const latest = window.latestRequests
    .map((request) => request.path + " " + ms(request.start) + "-" + ms(request.end))
    .join(", ");
  const tasks = window.significantTasks.length
    ? window.significantTasks.map((task) => ms(task.start) + "+" + ms(task.duration)).join(", ")
    : "none";
  return (
    label +
    ": simulated LCP " +
    ms(window.simulatedLcp) +
    " ms; observed FCP " +
    ms(window.observedFcp) +
    ", LCP " +
    ms(window.observedLcp) +
    " ms; " +
    window.requestsEnded +
    " requests ended before the observed LCP (" +
    window.apiRequestsEnded +
    " API), latest: " +
    (latest || "none") +
    "; tasks of " +
    LANTERN_SIGNIFICANT_TASK_MS +
    " ms or more started before it (start+duration): " +
    tasks
  );
}

/** Routes whose median LCP breached, from assertMedianRunBudgets' messages. */
function lcpBreachedPaths(budgetErrors, paths) {
  return paths.filter((pathname) =>
    budgetErrors.some((error) => error.startsWith(pathname + ": " + LCP_AUDIT + " median ")),
  );
}

module.exports = {
  LANTERN_SIGNIFICANT_TASK_MS,
  describeLcpWindow,
  formatLcpWindow,
  lcpBreachedPaths,
};
