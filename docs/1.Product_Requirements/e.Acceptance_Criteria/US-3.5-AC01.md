# US-3.5-AC01: Follow/Unfollow Functionality

---

**AC ID**: US-3.5-AC01  
**Story ID**: [US-3.5](../d.User_stories/US-3.5-user-following.md)  
**Status**: Verified  
**Priority**: Medium  
**Test Method**: Integration + E2E  
**Created**: 2025-01-21  
**Updated**: 2026-12-26

---

## Criterion

Users can follow/unfollow other users via POST /api/v1/users/:alias/follow and DELETE /api/v1/users/:alias/follow; users cannot follow themselves (422 error).

**SMART Criteria Checklist**:

- **Specific**: Clear API endpoints and self-follow prevention
- **Measurable**: Follow/unfollow works, 422 for self-follow
- **Achievable**: Standard follow pattern
- **Relevant**: Core social functionality
- **Time-bound**: N/A

## Test Method

Integration tests verify API functionality and E2E tests verify complete workflow.

## Evidence Required

- Follow button tests
- Follower count tests
- Self-follow prevention verification

## Verification

Verified on 2026-12-26 against [CI run 52013575847](https://github.com/Konstantinospil/FitVibe/actions/runs/52013575847) (pull request #803 at `068e75f`, all jobs green).

- `tests/backend/integration/leaderboard-follow.integration.test.ts`: following, and 422 for oneself
- `tests/frontend/e2e/community.spec.cjs`: following and unfollowing

## Related Artifacts

- **Story**: [US-3.5](../d.User_stories/US-3.5-user-following.md)
- **Epic**: [E3](../b.Epics/E3-sharing-and-community.md)
- **Requirement**: [FR-011](../a.Requirements/FR-011-sharing-and-community.md)
- **PRD Reference**: PRD §Sharing & Community
- **TDD Reference**: TDD §Sharing & Community

---

**Last Updated**: 2026-12-26
