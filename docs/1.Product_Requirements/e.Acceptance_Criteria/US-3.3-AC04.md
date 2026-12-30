# US-3.3-AC04: Bookmark Collection View

---

**AC ID**: US-3.3-AC04  
**Story ID**: [US-3.3](../d.User_stories/US-3.3-likes-bookmarks.md)  
**Status**: Verified  
**Priority**: Medium  
**Test Method**: E2E  
**Created**: 2025-01-21  
**Updated**: 2026-12-30

---

## Criterion

The Library's Bookmarks tab lists the athlete's bookmarked workouts, most recently bookmarked first, from `GET /api/v1/feed/bookmarks` (50 by default, at most 100, with the total). Each opens the workout dialog. A workout that is no longer shared can still be copied and unbookmarked, but not nodded, commented on or reported.

> The route differs from the first version of this criterion. ADR-079 records the decision.

> **To be replaced:** US-3.12-AC03 replaces this criterion once built ([ADR-084](../../2.Technical_Design_Document/2.f.Architectural_Decision_Documentation/ADR-084-library-nods-calendar-and-live-workout.md)). It describes the app until then.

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

Verified on 2026-12-26 against [CI run 52020801127](https://github.com/Konstantinospil/FitVibe/actions/runs/52020801127) (pull request #803 at `75aa1e8`, all jobs green).

- `tests/backend/integration/follow-bookmark-lists.integration.test.ts`: order and total
- `tests/backend/modules/feed/feed.controller.test.ts`: 50 by default and at most 100
- `tests/frontend/components/FeedWorkoutDialog.test.tsx`: what a workout that is no longer shared still offers
- `tests/frontend/e2e/community.spec.cjs`: the tab in the Library

## Related Artifacts

- **Story**: [US-3.3](../d.User_stories/US-3.3-likes-bookmarks.md)
- **Epic**: [E3](../b.Epics/E3-sharing-and-community.md)
- **Requirement**: [FR-011](../a.Requirements/FR-011-sharing-and-community.md)
- **PRD Reference**: PRD §Sharing & Community
- **TDD Reference**: TDD §Sharing & Community

---

**Last Updated**: 2026-12-30
