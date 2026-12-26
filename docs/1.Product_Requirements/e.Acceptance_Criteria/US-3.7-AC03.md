# US-3.7-AC03: Report Rate Limiting

---

**AC ID**: US-3.7-AC03  
**Story ID**: [US-3.7](../d.User_stories/US-3.7-content-reporting.md)  
**Status**: Verified  
**Priority**: Medium  
**Test Method**: Integration  
**Created**: 2025-01-21  
**Updated**: 2026-12-26

---

## Criterion

A user can file 10 reports a day, sessions and comments together; the next one answers `429`.

**SMART Criteria Checklist**:

- **Specific**: Clear rate limit (10 per day per user) and error response
- **Measurable**: Rate limit enforced, 429 returned when exceeded
- **Achievable**: Standard rate limiting pattern
- **Relevant**: Prevents abuse of reporting system
- **Time-bound**: Per day window

## Test Method

Integration tests verify rate limiting behavior and error responses.

## Evidence Required

- `tests/backend/integration/content-moderation.integration.test.ts`

## Verification

Verified on 2026-12-26 against [CI run 52013575847](https://github.com/Konstantinospil/FitVibe/actions/runs/52013575847) (pull request #803 at `068e75f`, all jobs green).

- `tests/backend/integration/content-moderation.integration.test.ts`: 10 reports a day, then 429

## Related Artifacts

- **Story**: [US-3.7](../d.User_stories/US-3.7-content-reporting.md)
- **Epic**: [E3](../b.Epics/E3-sharing-and-community.md)
- **Requirement**: [FR-011](../a.Requirements/FR-011-sharing-and-community.md)
- **PRD Reference**: PRD §Sharing & Community
- **TDD Reference**: TDD §Sharing & Community

---

**Last Updated**: 2026-12-26
