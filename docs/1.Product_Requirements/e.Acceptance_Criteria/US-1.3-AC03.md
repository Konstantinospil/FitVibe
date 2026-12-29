# US-1.3-AC03: Profile E2E Tests

---

**AC ID**: US-1.3-AC03  
**Story ID**: [US-1.3](../d.User_stories/US-1.3-profile-testing.md)  
**Status**: Verified  
**Priority**: Medium  
**Test Method**: E2E  
**Created**: 2025-01-21  
**Updated**: 2025-12-14  
**Completed**: 2025-12-14

---

## Criterion

E2E tests verify complete profile editing workflow including form validation, submission, and persistence.

**SMART Criteria Checklist**:

- **Specific**: Clear test workflow (validation, submission, persistence)
- **Measurable**: E2E test results
- **Achievable**: Standard E2E testing
- **Relevant**: Ensures end-to-end functionality
- **Time-bound**: N/A

## Test Method

E2E tests verify complete user workflows.

## Evidence Required

- `tests/frontend/e2e/smoke.spec.cjs`: "[E2E-SMOKE-013] athlete saves complete editable profile across navigation"; "[E2E-SMOKE-014] Settings rejects invalid profile edits and preserves persisted data"

## Verification

Verified on 2026-12-28 against [CI run 52328258659](https://github.com/Konstantinospil/FitVibe/actions/runs/52328258659) (pull request #809 at `d22f8cbd`, all jobs green), with the tests named above.

## Related Artifacts

- **Story**: [US-1.3](../d.User_stories/US-1.3-profile-testing.md)
- **Epic**: [E1](../b.Epics/E1-profile-and-settings.md)
- **Requirement**: [FR-009](../a.Requirements/FR-009-profile-and-settings.md)
- **PRD Reference**: PRD §Profile & Settings
- **TDD Reference**: TDD §Profile & Settings

---

**Last Updated**: 2026-12-28
