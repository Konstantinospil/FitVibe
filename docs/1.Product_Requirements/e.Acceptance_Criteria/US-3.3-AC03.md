# US-3.3-AC03: Bookmark Functionality

---

**AC ID**: US-3.3-AC03  
**Story ID**: [US-3.3](../d.User_stories/US-3.3-likes-bookmarks.md)  
**Status**: Verified  
**Priority**: Medium  
**Test Method**: E2E  
**Created**: 2025-01-21  
**Updated**: 2026-12-30

---

## Criterion

An athlete can bookmark a shared workout and remove the bookmark via `POST` and `DELETE /api/v1/feed/session/:sessionId/bookmark`; both are idempotent. A bookmark keeps access after the owner stops sharing the workout; deletion or a block ends it (ADR-010).

> **To be replaced:** US-3.12-AC01 and US-3.12-AC02 replace this criterion once built ([ADR-084](../../2.Technical_Design_Document/2.f.Architectural_Decision_Documentation/ADR-084-library-nods-calendar-and-live-workout.md)). It describes the app until then.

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

Verified on 2026-12-26 against [CI run 52020801127](https://github.com/Konstantinospil/FitVibe/actions/runs/52020801127) (pull request #803 at `75aa1e8`, all jobs green).

- `tests/backend/integration/community-criteria.integration.test.ts`: repeating either request changes nothing, and deletion ends the bookmark
- `tests/backend/integration/follow-bookmark-lists.integration.test.ts`: it outlasts sharing, and a block ends it

## Related Artifacts

- **Story**: [US-3.3](../d.User_stories/US-3.3-likes-bookmarks.md)
- **Epic**: [E3](../b.Epics/E3-sharing-and-community.md)
- **Requirement**: [FR-011](../a.Requirements/FR-011-sharing-and-community.md)
- **PRD Reference**: PRD §Sharing & Community
- **TDD Reference**: TDD §Sharing & Community

---

**Last Updated**: 2026-12-30
