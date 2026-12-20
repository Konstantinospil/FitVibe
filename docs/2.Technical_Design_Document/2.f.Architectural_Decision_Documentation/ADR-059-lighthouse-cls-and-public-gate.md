# ADR-059: Lighthouse gates layout shift, and the real-backend public audit blocks

**Date:** 2026-12-20
**Status:** Accepted
**Author:** FitVibe team (drafted with Claude)
**Cross-References:** ADR-022 (comprehensive Lighthouse testing), ADR-025 (CI Lighthouse thresholds), issue #634 (experiment contract), PR #767, `docs/2.Technical_Design_Document/FRONTEND_AUTHENTICATED_STARTUP.md` §3b, `tests/perf/lighthouserc.ci.json`

---

## Context

An investigation of the flaky authenticated Lighthouse step (E2E shard 1, CI run 50554079609: `/cookie` LCP median 3,002 ms against 3,000 ms) found three gaps in what the Lighthouse gates check:

1. **Layout shift was never asserted.** `/settings` had a CLS of 0.33–0.44 in about half the runs (median 0.40 over the 7 CI runs checked, above the Core Web Vitals "poor" threshold of 0.25). It was noted in the startup document as "not asserted" and stayed unfixed. Every other route measured at most 0.019; backoffice routes 0.000.
2. **The real-backend public audit could not fail on a budget.** Its step ran with `continue-on-error: true`, and `run-lighthouse-public-real.cjs` only warned on median breaches ("remain diagnostic until this runner has validated CI evidence"). In those 7 runs every route had 4/4 valid runs, so the audit is reliable; its only breach, public `/cookie` at 3,111–3,178 ms in every run, went unseen.
3. **Some authenticated runs measured the wrong graph.** When a text LCP paints in the same frame as FCP, Lantern simulates it from the FCP graph: the document and its render-blocking CSS, no scripts (`LargestContentfulPaint.isSameFrameTextLcp`). Signed-in pages render in the browser because the server has no session, so such a run scored about 850 ms for a page that needs about 2,900 ms. Two such runs out of four would have put the median near 1,870 ms and hidden a regression.

## Decision

1. `tests/perf/lighthouserc.ci.json` asserts `cumulative-layout-shift` with a median of at most **0.1**, the Core Web Vitals "good" threshold. All runners read their budgets from that file, so the authenticated, public and backoffice audits all judge it. The local `lighthouserc.json` asserts the same value. ADR-025's 15% CI allowance is for timing metrics that depend on runner speed; layout shift has no such allowance.
2. The real-backend public audit (`Audit public pages with Lighthouse through real E2E ingress`) is **blocking**: the runner exits 1 on a median breach, like the athlete and backoffice runners, and the step has no `continue-on-error`. It keeps `if: always() && matrix.shard == 1`, so it still runs, and keeps its evidence, when the athlete audit has failed. `tests/perf/ssr-diagnostics.test.cjs` and `lighthouse-public-scenarios.test.cjs` fail if either part is undone.
3. The authenticated runner **re-collects a same-frame text LCP run once** (`tests/perf/lighthouse-client-lcp-recovery.cjs`), with the same limits as the existing recoveries (§3b of the startup document): it shares the run's single retry, is capped per step, and every attempt's report and every recovery (`client-lcp-recoveries.json`) is kept. A run whose LCP paints after FCP is never retried, so the recovery can only make the median stricter. A second same-frame run is kept as measured, so the recovery never fails a job by itself. It applies to the authenticated runner only: public pages are server-rendered, where Lantern's same-frame shortcut is correct.

## Consequences

- A layout shift like `/settings`' fails CI instead of being noted and left. Fixed in the same PR (the Settings panels now render together).
- A public page that goes over budget fails CI. The `/cookie` breach is fixed in the same PR (it no longer waits for the Terms and Privacy strings).
- The authenticated median can no longer be pulled down by runs Lantern simulated without scripts. On CI hardware such runs were about 4% of runs; each costs one extra Lighthouse navigation (about 12 s).
- The CLS budget leaves at least a 5× margin on every route measured today, so it adds no flakiness.

## Alternatives Considered

| Option                              | Description                                     | Reason Rejected                                                                                 |
| ----------------------------------- | ----------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| CLS 0.25                            | Gate only "poor" layout shift                   | Lets a 0.24 shift through; every route but `/settings` is already ≤ 0.019                       |
| CLS with a 15% CI allowance (0.115) | Apply ADR-025's allowance                       | The allowance covers runner speed; it would accept "needs improvement" layout shift             |
| Keep the public audit diagnostic    | Leave `continue-on-error` and warn-only budgets | It hid a deterministic breach in every run                                                      |
| Mark same-frame runs invalid        | Exclude them from coverage                      | Coverage requires every configured run, so two in a row on one route would fail the job (flaky) |
| Accept same-frame runs              | Status quo                                      | Lets an artifact decide the median                                                              |

## References

- `tests/perf/lighthouserc.ci.json`, `tests/perf/lighthouserc.json`
- `tests/perf/lighthouse-score-contract.cjs`, `tests/perf/lighthouse-public-budgets.cjs`
- `tests/perf/lighthouse-client-lcp-recovery.cjs` and its test
- `.github/workflows/ci.yml` (E2E job, shard 1)
- Lighthouse trace engine: `models/trace/lantern/metrics/LargestContentfulPaint.js` (`isSameFrameTextLcp`, `SAME_FRAME_TIMESTAMP_TOLERANCE_US`)

## Status Log

| Version | Date       | Change        | Author                             |
| ------- | ---------- | ------------- | ---------------------------------- |
| v1.0    | 2026-12-20 | Initial draft | FitVibe team (drafted with Claude) |
