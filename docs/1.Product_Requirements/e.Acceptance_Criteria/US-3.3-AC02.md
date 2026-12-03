# US-3.3-AC02: Nod Counts

---

**AC ID**: US-3.3-AC02  
**Story ID**: [US-3.3](../d.User_stories/US-3.3-likes-bookmarks.md)  
**Status**: Approved  
**Priority**: Medium  
**Test Method**: Integration + component  
**Created**: 2025-01-21  
**Updated**: 2026-12-03

---

## Criterion

Feed cards and the workout dialog show each shared performance's nod count next to the nod mark (#273). The count updates as soon as the athlete nods or takes the nod back, and is restored with an error message if the request fails; the feed and Billboard then reload within ≤500ms of the server's answer. On one's own performance the count shows without the nod action. The control states whether the athlete has nodded (`aria-pressed`) and its accessible name includes the count, in all five languages.

**SMART Criteria Checklist**:

- **Specific**: Where counts show and how they change
- **Measurable**: Count, pressed state and timing are asserted
- **Achievable**: Uses the feed's existing stats
- **Relevant**: Makes nods visible to the athlete who earned them
- **Time-bound**: Reload within ≤500ms

## Test Method

Integration + component.

## Evidence Required

- `tests/frontend/components/NodButton.test.tsx` (optimistic count, rollback, own performance)
- `tests/frontend/components/FeedWorkoutDialog.test.tsx`
- `tests/backend/integration/feed-nods-billboard.integration.test.ts` (feed stats include nods)
- `node tests/qa/check-i18n.cjs`

## Related Artifacts

- **Story**: [US-3.3](../d.User_stories/US-3.3-likes-bookmarks.md)
- **Epic**: [E3](../b.Epics/E3-sharing-and-community.md)
- **Requirement**: [FR-011](../a.Requirements/FR-011-sharing-and-community.md)
- **ADR**: [ADR-053](../../2.Technical_Design_Document/2.f.Architectural_Decision_Documentation/ADR-053-nods-reward-performances.md)

---

**Last Updated**: 2026-12-03  
**Verified By**: {Name/Team}  
**Verified Date**: {YYYY-MM-DD}
