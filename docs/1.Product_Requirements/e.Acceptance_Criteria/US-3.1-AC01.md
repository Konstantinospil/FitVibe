# US-3.1-AC01: Public Feed Access

---

**AC ID**: US-3.1-AC01  
**Story ID**: [US-3.1](../d.User_stories/US-3.1-public-feed.md)  
**Status**: Verified  
**Priority**: Medium  
**Test Method**: Integration + E2E  
**Created**: 2025-01-21  
**Updated**: 2026-12-26

---

## Criterion

Authenticated users can access public feed via GET /api/v1/feed?scope=public with pagination (default 20 items per page, max 100); feed returns public sessions only.

**SMART Criteria Checklist**:

- **Specific**: Clear API endpoint, scope, and pagination
- **Measurable**: Pagination default 20, max 100, only public sessions
- **Achievable**: Standard feed pattern
- **Relevant**: Core functionality for content discovery
- **Time-bound**: N/A

## Test Method

Integration tests verify API functionality and E2E tests verify complete workflow.

## Evidence Required

- Feed API responses
- Pagination tests
- UI screenshots

## Verification

Verified on 2026-12-26 against [CI run 52013575847](https://github.com/Konstantinospil/FitVibe/actions/runs/52013575847) (pull request #803 at `068e75f`, all jobs green).

- `tests/backend/modules/feed/feed.controller.test.ts`: 20 items by default and at most 100
- `tests/backend/integration/community-criteria.integration.test.ts`: paging, and private workouts stay out

## Related Artifacts

- **Story**: [US-3.1](../d.User_stories/US-3.1-public-feed.md)
- **Epic**: [E3](../b.Epics/E3-sharing-and-community.md)
- **Requirement**: [FR-011](../a.Requirements/FR-011-sharing-and-community.md)
- **PRD Reference**: PRD §Sharing & Community
- **TDD Reference**: TDD §Sharing & Community

---

**Last Updated**: 2026-12-26
