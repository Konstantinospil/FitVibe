"use strict";
const assert = require("node:assert/strict");
const { test } = require("node:test");
const {
  MAX_CLIENT_LCP_RECOVERIES_PER_STEP,
  isSameFrameTextLcp,
  shouldRetrySameFrameClientLcp,
} = require("./lighthouse-client-lcp-recovery.cjs");

// Shapes from Lighthouse 13 reports of /dashboard: a same-frame run (simulated LCP
// 852 ms) and an ordinary one (2920 ms) with the same LCP element.
function report({ fcpTs, lcpTs, subparts = ["timeToFirstByte", "elementRenderDelay"] }) {
  return {
    audits: {
      metrics: {
        details: {
          items: [
            { observedFirstContentfulPaintTs: fcpTs, observedLargestContentfulPaintTs: lcpTs },
          ],
        },
      },
      "lcp-breakdown-insight": {
        details: {
          items: [
            { type: "table", items: subparts.map((subpart) => ({ subpart })) },
            { type: "node" },
          ],
        },
      },
    },
  };
}
const sameFrame = () => report({ fcpTs: 1177998630, lcpTs: 1177998630 });
const afterFcp = () => report({ fcpTs: 1184479819, lcpTs: 1184556694 });

test("A text LCP painted in the FCP frame is re-collected once", () => {
  assert.equal(isSameFrameTextLcp(sameFrame()), true);
  assert.equal(shouldRetrySameFrameClientLcp(sameFrame(), 1, 0), true);
  // A second same-frame attempt is kept as measured, never failed.
  assert.equal(shouldRetrySameFrameClientLcp(sameFrame(), 2, 0), false);
});

test("Lighthouse's 10 µs same-frame tolerance is honoured", () => {
  assert.equal(isSameFrameTextLcp(report({ fcpTs: 1000, lcpTs: 1009 })), true);
  assert.equal(isSameFrameTextLcp(report({ fcpTs: 1000, lcpTs: 1011 })), false);
});

test("A run whose LCP paints after FCP is never retried", () => {
  assert.equal(isSameFrameTextLcp(afterFcp()), false);
  assert.equal(shouldRetrySameFrameClientLcp(afterFcp(), 1, 0), false);
});

test("An image LCP keeps Lantern's own image handling", () => {
  const image = report({
    fcpTs: 5000,
    lcpTs: 5000,
    subparts: [
      "timeToFirstByte",
      "resourceLoadDelay",
      "resourceLoadDuration",
      "elementRenderDelay",
    ],
  });
  assert.equal(isSameFrameTextLcp(image), false);
});

test("Incomplete reports are never retried", () => {
  assert.equal(isSameFrameTextLcp({}), false);
  assert.equal(isSameFrameTextLcp(report({ fcpTs: undefined, lcpTs: 1000 })), false);
  assert.equal(isSameFrameTextLcp(report({ fcpTs: 1000, lcpTs: 1000, subparts: [] })), false);
});

test("Recoveries are capped per step", () => {
  assert.equal(
    shouldRetrySameFrameClientLcp(sameFrame(), 1, MAX_CLIENT_LCP_RECOVERIES_PER_STEP),
    false,
  );
});
