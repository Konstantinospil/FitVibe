# US-3.4-AC01: Comment Creation

---

**AC ID**: US-3.4-AC01  
**Story ID**: [US-3.4](../d.User_stories/US-3.4-comments.md)  
**Status**: Verified  
**Priority**: Medium  
**Test Method**: E2E  
**Created**: 2025-01-21  
**Updated**: 2026-12-26

---

## Criterion

Users can comment on public sessions via POST /api/v1/feed/item/:feedItemId/comments with body (plain text, max 500 chars); comments are idempotent.

**SMART Criteria Checklist**:

- **Specific**: Clear API endpoint, format, and size limit
- **Measurable**: Comments created, max 500 chars, idempotent
- **Achievable**: Standard comment pattern
- **Relevant**: Core social engagement functionality
- **Time-bound**: N/A

## Test Method

E2E tests verify comment creation.

## Evidence Required

- Comment UI screenshots
- Comment creation tests

## Verification

Verified on 2026-12-26 against [CI run 52013575847](https://github.com/Konstantinospil/FitVibe/actions/runs/52013575847) (pull request #803 at `068e75f`, all jobs green).

- `tests/backend/integration/community-criteria.integration.test.ts`: a repeated request is stored once; 500 characters are the limit
- `tests/frontend/e2e/community.spec.cjs`: commenting

## Related Artifacts

- **Story**: [US-3.4](../d.User_stories/US-3.4-comments.md)
- **Epic**: [E3](../b.Epics/E3-sharing-and-community.md)
- **Requirement**: [FR-011](../a.Requirements/FR-011-sharing-and-community.md)
- **PRD Reference**: PRD §Sharing & Community
- **TDD Reference**: TDD §Sharing & Community

---

**Last Updated**: 2026-12-26
