# ADR-058: The app shell adapts to its content, owns the main landmark and contains page failures

**Date:** 2026-12-14
**Status:** Accepted (2026-12-28, by the product owner)
**Author:** FitVibe team (drafted with Claude)
**Cross-References:** ADR-020 (accessibility, WCAG 2.2 AA), ADR-023 (SSR), QA Plan VIZ-RESP-05 (Appendix D.13), `apps/frontend/src/components/AppHeader.tsx`, `apps/frontend/src/hooks/useCompactOnOverflow.ts`, `apps/frontend/src/layouts/PageShell.tsx`, `apps/frontend/src/routes/ProtectedRoutes.tsx`, `tests/frontend/visual/pages/layout-guards.spec.ts`

---

## Context

A hygiene pass on `feature` (2026-12-14) found the app shell broke at many window widths:

- The header showed its labels from 1280px, a breakpoint chosen for English. In French the sign-out button was cut off by up to 114px at 1280px and 28px at 1366px; Greek and German overflowed too. The rule meant to hide the sign-out label below 1280px targeted `.app-header__logout-label`, which was never rendered, so the label never hid and the phone header took three rows.
- Action rows (panel footers, dialog footers) did not wrap, and panels clipped with `overflow: hidden`. Focusing a clipped button scrolled the panel sideways with no way back.
- Every page rendered its own `<main>` inside the shell's `<main>`: two main landmarks on every app page.
- History cards repeated the whole workout title in a no-wrap "Details: {title}" button, and Calendar's history column got a seventh of the width (113px at 900px). The button sat outside its card, which `overflow: hidden` hid and focus scrolled into view by shifting the card; E2E clicks only worked because Playwright scrolled the hidden panel.
- A page that threw while rendering replaced the whole screen, header and navigation included, with the router-level error boundary, which showed the raw JavaScript error.
- The responsive guard only ran from 1024px, measured `document.body` (which cannot overflow: the page scrolls inside the shell), and its long-string mode set a flag the app never read.

## Decision

1. **Header labels collapse when they do not fit, not at a fixed width.** Below 1280px CSS alone collapses them, as before, so server-rendered HTML is right for English at every width. From 1280px, `useCompactOnOverflow` measures the labelled header; when it is wider than the window it sets `data-compact` and the same collapse rules apply. The measurement reads the full layout (it removes `data-compact` for the read), so the header cannot flip back and forth. Sign-out keeps its name through `aria-label` when its label is hidden.
2. **On phones the header has two rows**: brand and utilities, then the six navigation targets sharing the width evenly, from 320px.
3. **Action rows wrap.** Panel and dialog footers wrap their buttons to new rows; a full-width button, or a cookie action alone on its row, wraps its label instead of overflowing. Panels clip with `overflow: clip`, so they are not scroll containers a focus change can shift.
4. **Cards keep their content inside narrow columns.** A "Details" button shows the short label and keeps "Details: {title}" as its accessible name, as `HomeFeedCard` already did. Calendar's history and weekly-plan columns get the same minimum width as Home's side columns. A schedule card's actions move below its title when the column is too narrow for both, and long tokens in user-typed titles break only where they do not fit.
5. **The shell owns the only `<main>`** (the skip link's target). Pages render a `<section aria-labelledby>` named by their heading.
6. **Each page has its own error boundary inside the layout.** A failing page shows the boundary in the content area; header and navigation keep working. The boundary shows translated copy; the error itself is logged and reported as before.
7. **The responsive guard measures what users see**: at every width, in every shipped locale, no control or heading may extend past the viewport or past an ancestor that clips it (`layout-guards.spec.ts`, QA Plan D.13). It also checks the main landmark. Its fixtures include workout history with long titles, so the narrow history columns are exercised.

## Consequences

- Long translations get an icon-only header on wide windows where English keeps its labels. Adding a locale needs no CSS change.
- A small layout cost: one ResizeObserver on the header, measuring only when its width or labels change.
- Server-rendered HTML for a long locale at 1280px or wider shows labels until the client measures, which can shift the header once on load. English, the default, is unaffected.
- Between 769px and 1279px Calendar's month view is narrower than before (344px at 900px), in exchange for usable history and weekly-plan columns. From 1280px the proportions are nearly unchanged.
- Users no longer see raw error text on a page crash; support relies on the reported error instead.
- Page tests that looked for a named `main` now look for a named `region`.
- Visual baselines at phone widths change (two-row header).

## Alternatives Considered

| Option                        | Description                                           | Reason Rejected                                                                              |
| ----------------------------- | ----------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| Raise the breakpoint          | Show labels only from about 1400px, where French fits | English loses labels it has room for, and the next translation can break it again            |
| Ellipsize navigation labels   | Let labels shrink with `text-overflow: ellipsis`      | "Tableau de b…" style labels are harder to read than icons with names                        |
| Let every `Button` label wrap | Drop `white-space: nowrap` from the UI package        | Rows would squeeze labels onto two lines before wrapping buttons to new rows                 |
| Keep the raw error message    | Show `error.message` in the boundary                  | Internals such as "reading 'map'" mean nothing to users and can expose implementation detail |

## Status Log

| Date       | Change                                                                                                                        |
| ---------- | ----------------------------------------------------------------------------------------------------------------------------- |
| 2026-12-14 | Proposed                                                                                                                      |
| 2026-12-28 | Compared with the code (#808 C7): header, single main landmark, error boundary per page and responsive guard are as described |
| 2026-12-28 | Accepted by the product owner                                                                                                 |
