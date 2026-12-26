# US-3.3-AC05: Monthly Billboard

---

**AC ID**: US-3.3-AC05  
**Story ID**: [US-3.3](../d.User_stories/US-3.3-likes-bookmarks.md)  
**Status**: Verified  
**Priority**: Medium  
**Test Method**: Integration + component + visual  
**Created**: 2026-12-03  
**Updated**: 2026-12-26

---

## Criterion

Home's centre column shows the Billboard in place of "Trending workouts" (`GET /api/v1/feed/billboard`). It counts nods given in the current calendar month in UTC (`start <= created_at < start of next month`) and shows (1) shared performances ranked by those nods, each with its rank and this month's nods, and (2) the athlete of the month, whose performances received the most of them. Only performances currently shared publicly, completed, not deleted, by active accounts, with no block between viewer and owner, count; nods on one's own performance never count. Ties go to the performance (or athlete) that reached its count first, then to the lower id. Nods are never reset: the next month starts from the retained history. Empty, loading and error states explain themselves.

**SMART Criteria Checklist**:

- **Specific**: The window, both rankings, eligibility and ties are defined
- **Measurable**: Each rule is covered against real Postgres
- **Achievable**: A query over retained nods; no scheduled job
- **Relevant**: Surfaces the month's standout performances on Home
- **Time-bound**: The current calendar month

## Test Method

Integration + component + visual.

## Evidence Required

- `tests/backend/integration/feed-nods-billboard.integration.test.ts` (month edges, ranking and ties, eligibility, limit)
- `tests/backend/modules/feed/feed.controller.test.ts` (limit default and cap, sign-in)
- `tests/frontend/pages/Home.test.tsx`, `tests/frontend/services/api.functions.test.ts`
- Home visual baselines

## Related Artifacts

- **Story**: [US-3.3](../d.User_stories/US-3.3-likes-bookmarks.md)
- **Epic**: [E3](../b.Epics/E3-sharing-and-community.md)
- **Requirement**: [FR-011](../a.Requirements/FR-011-sharing-and-community.md)
- **ADR**: [ADR-053](../../2.Technical_Design_Document/2.f.Architectural_Decision_Documentation/ADR-053-nods-reward-performances.md)

## Verification

Verified on 2026-12-26 against [CI run 52020801127](https://github.com/Konstantinospil/FitVibe/actions/runs/52020801127) (pull request #803 at `75aa1e8`, all jobs green).

- `tests/backend/integration/feed-nods-billboard.integration.test.ts`: the month, the ranking, all ties and who counts
- `tests/frontend/pages/Home.test.tsx`: the Billboard, and its empty and error states

---

**Last Updated**: 2026-12-26
