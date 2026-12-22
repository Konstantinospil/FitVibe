# FR-015 — Vibe Balance

---

**Requirement ID**: FR-015  
**Type**: Functional Requirement  
**Title**: Vibe Balance  
**Status**: Done  
**Priority**: High  
**Gate**: GOLD  
**Owner**: ENG/UX  
**Created**: 2026-11-29  
**Updated**: 2026-12-03

> **Done 2026-12-03.** Released to `main` in #709 (30 November). E22, US-22.1 and US-22.2 are Done, and all six acceptance criteria (US-22.1-AC01–AC03, US-22.2-AC01–AC03) are Verified against [CI run 46376372054](https://github.com/Konstantinospil/FitVibe/actions/runs/46376372054) on `feature` at `8ee6717a`, including the browser evidence in `insights.spec.cjs`.

---

## Executive Summary

FitVibe shall show athletes how their training is spread across the six Vibes, next to each Vibe's level and its current form. It is MVP core-loop step 4 (issue #700).

Fitness is multidimensional and progress is personal. Balance means understanding the whole, not maximising one Vibe, and not making every Vibe equal.

## Business Context

- **Business Objective**: Make the six-Vibe model visible as training data, not only as an avatar.
- **Target Users**: Authenticated athletes, looking at their own training.
- **Scope Boundary**: The view lives on Insights (`/insights`) and follows its period. The Vibeform (E21, #348) reads the same capability calculation but is specified separately.

## Functional Requirements

### Training distribution

- For a period the athlete picks (7, 30 or 90 days, or custom dates), show each Vibe's share of the training in that period.
- A workout can train several Vibes. The share is based on each completed workout's stored impact on each Vibe (0–1), so it reflects what was trained, not how big the numbers were.
- Show how many workouts trained each Vibe.

### Vibe levels

- Show each Vibe's level at the end of the period and its change over the period. Levels start at 0, have no upper limit and decay with rest ([ADR-061](../../2.Technical_Design_Document/2.f.Architectural_Decision_Documentation/ADR-061-uncapped-decaying-vibe-levels.md)).

### Form (detraining)

- Show each Vibe's form: the ADR-041 capability as a share of the athlete's own peak, from 0 to 100 %.
- Form drops while the athlete rests and must be rebuilt by training. It never drops below 15 % of the athlete's own peak.
- A Vibe never trained has no form, and says so; it is not shown as weak.

### One calculation

- Distribution, levels and form come from the backend (`GET /api/v1/progress/vibe-balance`). The frontend calculates none of them.
- The Vibeform (`GET /api/v1/vibeforms/me`, calculation version 3) uses the same capability calculation.

## Non-Goals

- No single composite balance or fitness score.
- No measured capability or benchmark results until the research in #353 is done; form is a training-derived estimate and must not be presented as a test result.
- Points, badges and leaderboards are unchanged (ADR-034).
- Not shown on public profiles or feed posts (#98 governs Vibeform visibility).

## Related Epic

- [E22: Vibe Balance](../b.Epics/E22-vibe-balance.md)

## Dependencies

- [FR-006: Gamification](./FR-006-gamification.md) (Vibe levels and their ledger)
- [FR-007: Analytics & Export](./FR-007-analytics-and-export.md) (Insights and its period)
- [NFR-004: Accessibility](./NFR-004-a11y.md), [NFR-006: Internationalization](./NFR-006-i18n.md)
- ADR-034 (Vibe progression), ADR-041 (capability and detraining model)

## Success Criteria (GOLD)

| Criterion                                                                            | Evidence                                                                                                                                       |
| ------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| The six Vibes show share, workouts, level and change, and form for the chosen period | `tests/backend/integration/vibe-balance.integration.test.ts`, `tests/frontend/pages/Insights.test.tsx`, `tests/frontend/e2e/insights.spec.cjs` |
| Empty and loading states explain themselves; errors offer a retry                    | `Insights.test.tsx` (Vibe balance block)                                                                                                       |
| Values are written out as text, not colour alone, in all five languages              | `VibeBalanceList`, `check-i18n.cjs`                                                                                                            |
| One backend calculation; a gamification rebuild doesn't change the distribution      | `vibe-balance.integration.test.ts`, `vibe-capability.test.ts`                                                                                  |
| No composite score; form is labelled an estimate                                     | `vibe-balance.service.test.ts`, the `vibeBalance.formNote` text                                                                                |

---

**Last Updated**: 2026-12-03  
**Next Review**: when the Vibeform or the Vibe balance calculation changes
