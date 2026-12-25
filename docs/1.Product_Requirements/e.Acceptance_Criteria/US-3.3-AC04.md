# US-3.3-AC04: Bookmark Collection View

---

**AC ID**: US-3.3-AC04  
**Story ID**: [US-3.3](../d.User_stories/US-3.3-likes-bookmarks.md)  
**Status**: Proposed  
**Priority**: Medium  
**Test Method**: E2E  
**Created**: 2025-01-21  
**Updated**: 2026-12-23

---

## Criterion

The Library's Bookmarks tab lists the athlete's bookmarked workouts, most recently bookmarked first, from `GET /api/v1/feed/bookmarks` (50 by default, at most 100, with the total). Each opens the workout dialog. A workout that is no longer shared can still be copied and unbookmarked, but not nodded, commented on or reported.

**SMART Criteria Checklist**:

- **Specific**: Clear API endpoint and pagination requirement
- **Measurable**: Bookmarked sessions displayed with pagination
- **Achievable**: Standard collection view pattern
- **Relevant**: Core functionality for accessing saved content
- **Time-bound**: N/A

## Test Method

E2E tests verify bookmark collection view.

## Evidence Required

- `tests/backend/integration/follow-bookmark-lists.integration.test.ts`
- `tests/frontend/components/SocialLists.test.tsx`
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
