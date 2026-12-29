# US-3.6-AC01: Session Cloning

---

**AC ID**: US-3.6-AC01  
**Story ID**: [US-3.6](../d.User_stories/US-3.6-session-cloning.md)  
**Status**: Verified  
**Priority**: Medium  
**Test Method**: Integration + E2E  
**Created**: 2025-01-21  
**Updated**: 2026-12-28

---

## Criterion

Users can copy another athlete's shared session via POST /api/v1/feed/session/:sessionId/clone; the copy is a planned session of the current user. POST /api/v1/sessions/:id/clone copies only the user's own sessions and answers 404 for others.

> The route differs from the first version of this criterion. ADR-079 records the decision.

**SMART Criteria Checklist**:

- **Specific**: Which route copies whose sessions
- **Measurable**: Cloned session created as planned session
- **Achievable**: Standard clone pattern
- **Relevant**: Core functionality for content reuse
- **Time-bound**: N/A

## Test Method

Integration tests verify clone functionality and E2E tests verify complete workflow.

## Evidence Required

- Clone functionality tests
- Cloned session verification

## Verification

Verified on 2026-12-27 by these tests, which run in the CI of [pull request #805](https://github.com/Konstantinospil/FitVibe/pull/805):

- `tests/backend/integration/community-criteria.integration.test.ts`: a planned copy through the feed, and 404 on the other route
- `tests/frontend/e2e/community.spec.cjs`: copying from Home

## Related Artifacts

- **Story**: [US-3.6](../d.User_stories/US-3.6-session-cloning.md)
- **Epic**: [E3](../b.Epics/E3-sharing-and-community.md)
- **Requirement**: [FR-011](../a.Requirements/FR-011-sharing-and-community.md)
- **PRD Reference**: PRD §Sharing & Community
- **TDD Reference**: TDD §Sharing & Community

---

**Last Updated**: 2026-12-28
