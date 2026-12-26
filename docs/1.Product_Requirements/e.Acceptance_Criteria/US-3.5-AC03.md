# US-3.5-AC03: Follow Rate Limiting

---

**AC ID**: US-3.5-AC03  
**Story ID**: [US-3.5](../d.User_stories/US-3.5-user-following.md)  
**Status**: Verified  
**Priority**: Medium  
**Test Method**: Integration  
**Created**: 2025-01-21  
**Updated**: 2026-12-26

---

## Criterion

Follow rate limiting: 50 follows per day per user; exceeding limit returns 429.

**SMART Criteria Checklist**:

- **Specific**: Clear rate limit and error response
- **Measurable**: 429 status code when limit exceeded
- **Achievable**: Standard rate limiting pattern
- **Relevant**: Prevents abuse
- **Time-bound**: 50 follows per day

## Test Method

Integration tests verify rate limiting.

## Evidence Required

- Rate limit tests

## Verification

Verified on 2026-12-26 against [CI run 52013575847](https://github.com/Konstantinospil/FitVibe/actions/runs/52013575847) (pull request #803 at `068e75f`, all jobs green).

- `tests/backend/integration/social-rate-limiting.integration.test.ts`: the 51st follow in a day is refused

## Related Artifacts

- **Story**: [US-3.5](../d.User_stories/US-3.5-user-following.md)
- **Epic**: [E3](../b.Epics/E3-sharing-and-community.md)
- **Requirement**: [FR-011](../a.Requirements/FR-011-sharing-and-community.md)
- **PRD Reference**: PRD §Sharing & Community
- **TDD Reference**: TDD §Sharing & Community

---

**Last Updated**: 2026-12-26
