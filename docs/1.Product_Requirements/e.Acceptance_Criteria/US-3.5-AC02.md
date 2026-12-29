# US-3.5-AC02: Follower Counts

---

**AC ID**: US-3.5-AC02  
**Story ID**: [US-3.5](../d.User_stories/US-3.5-user-following.md)  
**Status**: Verified  
**Priority**: Medium  
**Test Method**: Integration + E2E  
**Created**: 2025-01-21  
**Updated**: 2026-12-27

---

## Criterion

`GET /api/v1/users/:alias/followers` and `/following` return one page (20 by default, at most 100), newest first, with the total. Both need a signed-in athlete (`401`); a block between the two athletes refuses the list (`403`). Suspended or deleted accounts and athletes with a block against the viewer appear neither in the list nor in the total. The Dashboard shows the athlete both of their own lists with the count, and lets them follow or unfollow from there.

**SMART Criteria Checklist**:

- **Specific**: Clear count update and display requirements
- **Measurable**: Counts update correctly, displayed on the athlete's own Dashboard (ADR-072), paginated lists
- **Achievable**: Standard count pattern
- **Relevant**: User experience requirement
- **Time-bound**: N/A

## Test Method

Integration tests verify count updates and E2E tests verify UI display.

## Evidence Required

- `tests/backend/integration/follow-bookmark-lists.integration.test.ts`
- `tests/frontend/components/SocialLists.test.tsx`
- `tests/frontend/e2e/community.spec.cjs`

## Verification

Verified on 2026-12-26 against [CI run 52020801127](https://github.com/Konstantinospil/FitVibe/actions/runs/52020801127) (pull request #803 at `75aa1e8`, all jobs green).

- `tests/backend/integration/follow-bookmark-lists.integration.test.ts`: order, total, sign-in, blocks, and suspended or deleted accounts
- `tests/backend/modules/feed/feed.controller.test.ts`: 20 by default and at most 100
- `tests/frontend/components/SocialLists.test.tsx`: both lists on the Dashboard

## Related Artifacts

- **Story**: [US-3.5](../d.User_stories/US-3.5-user-following.md)
- **Epic**: [E3](../b.Epics/E3-sharing-and-community.md)
- **Requirement**: [FR-011](../a.Requirements/FR-011-sharing-and-community.md)
- **PRD Reference**: PRD §Sharing & Community
- **TDD Reference**: TDD §Sharing & Community

---

**Last Updated**: 2026-12-27
