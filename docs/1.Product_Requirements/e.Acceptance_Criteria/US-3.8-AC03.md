# US-3.8-AC03: Social E2E Tests

---

**AC ID**: US-3.8-AC03  
**Story ID**: [US-3.8](../d.User_stories/US-3.8-social-testing.md)  
**Status**: Verified  
**Priority**: Medium  
**Test Method**: E2E  
**Created**: 2025-01-21  
**Updated**: 2026-12-26

---

## Criterion

E2E tests verify complete social workflow including feed browsing, liking, commenting, following, and cloning.

**SMART Criteria Checklist**:

- **Specific**: Clear test scope (feed, liking, commenting, following, cloning)
- **Measurable**: E2E tests pass
- **Achievable**: Standard E2E testing approach
- **Relevant**: Ensures user experience quality
- **Time-bound**: N/A

## Test Method

E2E tests using Playwright covering complete user workflows.

## Evidence Required

- E2E test results
- UI screenshots

## Verification

Verified on 2026-12-26 against [CI run 52013575847](https://github.com/Konstantinospil/FitVibe/actions/runs/52013575847) (pull request #803 at `068e75f`, all jobs green).

- `tests/frontend/e2e/community.spec.cjs`: Home feed, nod, bookmark, follow, comment and copy, without a retry

## Related Artifacts

- **Story**: [US-3.8](../d.User_stories/US-3.8-social-testing.md)
- **Epic**: [E3](../b.Epics/E3-sharing-and-community.md)
- **Requirement**: [FR-011](../a.Requirements/FR-011-sharing-and-community.md)
- **PRD Reference**: PRD §Sharing & Community
- **TDD Reference**: TDD §Sharing & Community

---

**Last Updated**: 2026-12-26
