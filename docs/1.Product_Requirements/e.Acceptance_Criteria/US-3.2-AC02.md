# US-3.2-AC02: Privacy Protection

---

**AC ID**: US-3.2-AC02  
**Story ID**: [US-3.2](../d.User_stories/US-3.2-session-visibility.md)  
**Status**: Verified  
**Priority**: Medium  
**Test Method**: Integration + Security  
**Created**: 2025-01-21  
**Updated**: 2026-12-26

---

## Criterion

Switching session from private to public makes it visible in feed within ≤2s; switching from public to private removes it from feed immediately; past private data never leaked.

**SMART Criteria Checklist**:

- **Specific**: Clear timing requirements and privacy guarantee
- **Measurable**: Visibility changes within ≤2s, no data leakage
- **Achievable**: Realistic timing with proper privacy controls
- **Relevant**: Critical privacy requirement
- **Time-bound**: Visibility change ≤2s

## Test Method

Integration tests verify timing and security tests verify data leakage prevention.

## Evidence Required

- Privacy tests showing no data leakage
- Data leakage verification
- Feed update timing verification

## Verification

Verified on 2026-12-26 against [CI run 52013575847](https://github.com/Konstantinospil/FitVibe/actions/runs/52013575847) (pull request #803 at `068e75f`, all jobs green).

- `tests/backend/integration/community-criteria.integration.test.ts`: the next request shows a shared workout and no longer shows one that was taken back; copying and comments are refused

## Related Artifacts

- **Story**: [US-3.2](../d.User_stories/US-3.2-session-visibility.md)
- **Epic**: [E3](../b.Epics/E3-sharing-and-community.md)
- **Requirement**: [FR-011](../a.Requirements/FR-011-sharing-and-community.md)
- **PRD Reference**: PRD §Sharing & Community
- **TDD Reference**: TDD §Sharing & Community

---

**Last Updated**: 2026-12-26
