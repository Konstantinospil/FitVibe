# US-3.3-AC03: Bookmark Functionality

---

**AC ID**: US-3.3-AC03  
**Story ID**: [US-3.3](../d.User_stories/US-3.3-likes-bookmarks.md)  
**Status**: Proposed  
**Priority**: Medium  
**Test Method**: E2E  
**Created**: 2025-01-21  
**Updated**: 2026-12-23

---

## Criterion

An athlete can bookmark a shared workout and remove the bookmark via `POST` and `DELETE /api/v1/feed/session/:sessionId/bookmark`; both are idempotent. A bookmark keeps access after the owner stops sharing the workout; deletion or a block ends it (ADR-010).

**SMART Criteria Checklist**:

- **Specific**: Clear API endpoints and idempotency requirement
- **Measurable**: Bookmark/unbookmark works, idempotent behavior verified
- **Achievable**: Standard bookmark pattern
- **Relevant**: Core functionality for saving content
- **Time-bound**: N/A

## Test Method

E2E tests verify bookmark functionality.

## Evidence Required

- `tests/backend/integration/follow-bookmark-lists.integration.test.ts`
- `tests/frontend/components/FeedWorkoutDialog.test.tsx`
- `tests/frontend/e2e/community.spec.cjs`

## Verification

- [ ] Criterion is specific and measurable
- [ ] Test method is appropriate
- [ ] Evidence requirements are clear

## Related Artifacts

- **Story**: [US-3.3](../d.User_stories/US-3.3-likes-bookmarks.md)
- **Epic**: [E3](../b.Epics/E3-sharing-and-community.md)
- **Requirement**: [FR-011](../a.Requirements/FR-011-sharing-and-community.md)
- **PRD Reference**: PRD §Sharing & Community
- **TDD Reference**: TDD §Sharing & Community

---

**Last Updated**: 2026-12-23  
**Verified By**: {Name/Team}  
**Verified Date**: {YYYY-MM-DD}
