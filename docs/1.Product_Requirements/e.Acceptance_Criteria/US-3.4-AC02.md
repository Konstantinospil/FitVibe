# US-3.4-AC02: Comment Display

---

**AC ID**: US-3.4-AC02  
**Story ID**: [US-3.4](../d.User_stories/US-3.4-comments.md)  
**Status**: Verified  
**Priority**: Medium  
**Test Method**: E2E  
**Created**: 2025-01-21  
**Updated**: 2026-12-26

---

## Criterion

Comments are displayed with author info, timestamp, and proper formatting; comments list paginated (default 50 per page, at most 200).

**SMART Criteria Checklist**:

- **Specific**: Clear display requirements and pagination
- **Measurable**: Comments display author, timestamp, formatting, pagination
- **Achievable**: Standard comment display pattern
- **Relevant**: User experience requirement
- **Time-bound**: N/A

## Test Method

E2E tests verify comment display.

## Evidence Required

- Comment display tests
- Comment list screenshots

## Verification

Verified on 2026-12-26 against [CI run 52020801127](https://github.com/Konstantinospil/FitVibe/actions/runs/52020801127) (pull request #803 at `75aa1e8`, all jobs green).

- `tests/backend/modules/feed/feed.controller.test.ts`: 50 by default and at most 200
- `tests/frontend/components/FeedWorkoutDialog.test.tsx`: author, time and text
- `tests/frontend/e2e/community.spec.cjs`: comments are listed

## Related Artifacts

- **Story**: [US-3.4](../d.User_stories/US-3.4-comments.md)
- **Epic**: [E3](../b.Epics/E3-sharing-and-community.md)
- **Requirement**: [FR-011](../a.Requirements/FR-011-sharing-and-community.md)
- **PRD Reference**: PRD §Sharing & Community
- **TDD Reference**: TDD §Sharing & Community

---

**Last Updated**: 2026-12-26
