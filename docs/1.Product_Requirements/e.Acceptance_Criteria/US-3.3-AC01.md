# US-3.3-AC01: Nod and Take Back a Nod

---

**AC ID**: US-3.3-AC01  
**Story ID**: [US-3.3](../d.User_stories/US-3.3-likes-bookmarks.md)  
**Status**: Verified  
**Priority**: Medium  
**Test Method**: Unit + integration + component  
**Created**: 2025-01-21  
**Updated**: 2026-12-26

---

## Criterion

Given another athlete's completed session shared to the feed, when an athlete gives it a nod (`POST /api/v1/feed/item/:feedItemId/nod`), then one nod is recorded for that athlete and that performance, credited to the session's owner; giving it again changes nothing, and `DELETE` on the same route takes it back. A nod on one's own performance is refused (`422 E.FEED.SELF_NOD`). A nod is only accepted on a performance the athlete can currently see: public, or followers-only when they follow the owner, with no block either way (`403`); a performance no longer shared can't be nodded (`403` or `404`). Two athletes' performances of the same workout are nodded separately.

**SMART Criteria Checklist**:

- **Specific**: The routes, the one-nod rule and every refusal are named
- **Measurable**: Each rule has a status code and a test
- **Achievable**: Built on the existing feed item store
- **Relevant**: The single appreciation action of FitVibe
- **Time-bound**: N/A

## Test Method

Unit + integration + component.

## Evidence Required

- `tests/backend/integration/feed-nods-billboard.integration.test.ts` (nod rules, HTTP routes)
- `tests/backend/modules/feed/feed.service.test.ts` (self-nod, visibility, blocks)
- `tests/frontend/components/NodButton.test.tsx`, `tests/frontend/pages/Home.test.tsx`

## Related Artifacts

- **Story**: [US-3.3](../d.User_stories/US-3.3-likes-bookmarks.md)
- **Epic**: [E3](../b.Epics/E3-sharing-and-community.md)
- **Requirement**: [FR-011](../a.Requirements/FR-011-sharing-and-community.md)
- **ADR**: [ADR-053](../../2.Technical_Design_Document/2.f.Architectural_Decision_Documentation/ADR-053-nods-reward-performances.md)

## Verification

Verified on 2026-12-26 against [CI run 52013575847](https://github.com/Konstantinospil/FitVibe/actions/runs/52013575847) (pull request #803 at `068e75f`, all jobs green).

- `tests/backend/integration/feed-nods-billboard.integration.test.ts`: the nod rules
- `tests/frontend/e2e/community.spec.cjs`: giving a nod

---

**Last Updated**: 2026-12-26
