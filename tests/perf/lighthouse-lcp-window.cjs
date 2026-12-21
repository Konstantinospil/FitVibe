"use strict";
const path = require("node:path");
const { pathToFileURL } = require("node:url");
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
  // An unfinished request has a negative end time (as Lantern treats it), and an
  // inline data: URL never reaches the network.
  const ended = requests
    .filter(
      (request) =>
        request.protocol !== "data" &&
        !String(request.url).startsWith("data:") &&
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

// A wait under this is the simulator's own scheduling step, not a queue.
const CONNECTION_WAIT_SHOWN_MS = 1;

function nodeLabel(node) {
  if (node.type === "network") return requestPath(node.request?.url ?? "");
  return "CPU task (observed " + ms((node.event?.dur ?? 0) / 1000) + " ms)";
}

/**
 * The critical chain of Lantern's pessimistic LCP simulation, from the node
 * that ends last back to the document: each node's dependency that ended last.
 * `wait` is the time a node, once ready, spent before it started (a network
 * request waiting for a connection). For the first node of the chain, `busy`
 * lists the requests that held connections when it became ready.
 * `nodeTimings` is the simulation's Map of graph node to { startTime, endTime }.
 */
function describeCriticalChain(nodeTimings) {
  if (nodeTimings.size === 0) return { chain: [], busy: [] };
  const last = [...nodeTimings].sort((a, b) => b[1].endTime - a[1].endTime)[0][0];
  const chain = [];
  let readyAtLast;
  for (let node = last; node;) {
    const timing = nodeTimings.get(node);
    const dependency = (node.getDependencies?.() ?? [])
      .filter((candidate) => nodeTimings.has(candidate))
      .sort((a, b) => nodeTimings.get(b).endTime - nodeTimings.get(a).endTime)[0];
    const ready = dependency ? nodeTimings.get(dependency).endTime : timing.startTime;
    if (node === last) readyAtLast = ready;
    chain.push({
      label: nodeLabel(node),
      start: timing.startTime,
      end: timing.endTime,
      wait: Math.max(0, timing.startTime - ready),
    });
    node = dependency;
  }
  const busy = [...nodeTimings]
    .filter(
      ([node, timing]) =>
        node !== last &&
        node.type === "network" &&
        timing.startTime <= readyAtLast &&
        timing.endTime > readyAtLast,
    )
    .sort((a, b) => a[1].startTime - b[1].startTime)
    .map(([node, timing]) => ({
      label: nodeLabel(node),
      start: timing.startTime,
      end: timing.endTime,
    }));
  return { chain, busy };
}

function formatCriticalChain({ chain, busy }) {
  const span = (node) => node.label + " " + ms(node.start) + "-" + ms(node.end);
  const links = chain.map(
    (node) =>
      span(node) + (node.wait >= CONNECTION_WAIT_SHOWN_MS ? " (waited " + ms(node.wait) + ")" : ""),
  );
  const head = chain[0]?.label ?? "the last node";
  return (
    "simulated critical chain (start-end): " +
    links.join(" <- ") +
    "; in flight when " +
    head +
    " was ready: " +
    (busy.length ? busy.map(span).join(", ") : "none")
  );
}

/**
 * Replays Lantern's LCP for one run from its artifacts, as Lighthouse computed it
 * for the report, and returns its simulated critical chain as one line.
 */
async function simulatedLcpChain(artifacts, report) {
  const lighthouseDir = path.dirname(require.resolve("lighthouse/package.json"));
  const { LanternLargestContentfulPaint } = await import(
    pathToFileURL(
      path.join(lighthouseDir, "core/computed/metrics/lantern-largest-contentful-paint.js"),
    ).href
  );
  const settings = report.configSettings;
  const result = await LanternLargestContentfulPaint.request(
    {
      trace: artifacts.Trace,
      devtoolsLog: artifacts.DevtoolsLog,
      gatherContext: artifacts.GatherContext,
      settings,
      URL: artifacts.URL,
      SourceMaps: artifacts.SourceMaps,
      HostDPR: artifacts.HostDPR,
      simulator: null,
    },
    { computedCache: new Map(), settings },
  );
  return (
    "replayed LCP " +
    ms(result.timing) +
    " ms; " +
    formatCriticalChain(describeCriticalChain(result.pessimisticEstimate.nodeTimings))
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
  describeCriticalChain,
  formatLcpWindow,
  formatCriticalChain,
  lcpBreachedPaths,
  simulatedLcpChain,
};
