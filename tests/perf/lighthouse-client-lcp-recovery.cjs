"use strict";

// When a text LCP paints in the same frame as FCP, Lighthouse's Lantern simulates
// it from the FCP graph: the document and its render-blocking CSS, no scripts
// (`LargestContentfulPaint.isSameFrameTextLcp` in the trace engine). That holds
// for server-rendered text. Signed-in pages render their content in the browser,
// since the server has no session, so such a run charges none of the scripts that
// painted the element: about 850 ms for a page that needs about 2.9 s. Two such
// runs out of four would pull the median far below the page's real LCP.
//
// Re-collecting exactly that run once keeps the median honest:
// - only a run Lantern cannot have simulated from the scripts qualifies; a run
//   whose LCP paints after FCP is never retried, so the gate can only get stricter;
// - one retry per run (the attempt budget the other recoveries share) and a cap
//   per step; a run that is again same-frame is kept as measured, so this never
//   fails a job by itself;
// - the caller keeps every attempt's report and logs every recovery.

// Lighthouse's own tolerance for "same frame" (SAME_FRAME_TIMESTAMP_TOLERANCE_US).
const SAME_FRAME_TOLERANCE_US = 10;
// Subparts that only an image LCP has; a text LCP is first byte + render delay.
const IMAGE_LCP_SUBPARTS = new Set(["resourceLoadDelay", "resourceLoadDuration"]);

const MAX_CLIENT_LCP_RETRIES_PER_RUN = 1;
const MAX_CLIENT_LCP_RECOVERIES_PER_STEP = 8;

function lcpSubparts(report) {
  const items = report?.audits?.["lcp-breakdown-insight"]?.details?.items;
  const table = Array.isArray(items) ? items.find((item) => item?.type === "table") : undefined;
  return Array.isArray(table?.items) ? table.items.map((item) => item?.subpart) : [];
}

function isSameFrameTextLcp(report) {
  const metrics = report?.audits?.metrics?.details?.items?.[0];
  const fcp = metrics?.observedFirstContentfulPaintTs;
  const lcp = metrics?.observedLargestContentfulPaintTs;
  if (!Number.isFinite(fcp) || !Number.isFinite(lcp)) return false;
  if (Math.abs(lcp - fcp) > SAME_FRAME_TOLERANCE_US) return false;
  const subparts = lcpSubparts(report);
  return subparts.length > 0 && !subparts.some((subpart) => IMAGE_LCP_SUBPARTS.has(subpart));
}

function shouldRetrySameFrameClientLcp(
  report,
  attempt,
  recoveriesSoFar,
  maxRetries = MAX_CLIENT_LCP_RETRIES_PER_RUN,
  maxRecoveries = MAX_CLIENT_LCP_RECOVERIES_PER_STEP,
) {
  if (attempt > maxRetries || recoveriesSoFar >= maxRecoveries) return false;
  return isSameFrameTextLcp(report);
}

module.exports = {
  MAX_CLIENT_LCP_RECOVERIES_PER_STEP,
  MAX_CLIENT_LCP_RETRIES_PER_RUN,
  isSameFrameTextLcp,
  shouldRetrySameFrameClientLcp,
};
