# US-2.6-AC03: Exercise E2E Tests

---

**AC ID**: US-2.6-AC03  
**Story ID**: [US-2.6](../d.User_stories/US-2.6-exercise-testing.md)  
**Status**: Approved  
**Priority**: Medium  
**Test Method**: E2E  
**Created**: 2025-01-21  
**Updated**: 2025-12-14  
**Completed**: 2025-12-14

---

## Criterion

E2E tests verify complete exercise management workflow including creation, search, selection, and archival.

**SMART Criteria Checklist**:

- **Specific**: Clear test workflow (creation, search, selection, archival)
- **Measurable**: E2E test results
- **Achievable**: Standard E2E testing
- **Relevant**: Ensures end-to-end functionality
- **Time-bound**: N/A

## Test Method

E2E tests verify complete user workflows.

## Evidence Required

- `tests/frontend/e2e/smoke.spec.cjs`: "[E2E-SMOKE-005]"

## Verification

Not verified: the browser test that creates an exercise and ends in archiving it is #382.

## Related Artifacts

- **Story**: [US-2.6](../d.User_stories/US-2.6-exercise-testing.md)
- **Epic**: [E2](../b.Epics/E2-exercise-library.md)
- **Requirement**: [FR-010](../a.Requirements/FR-010-exercise-library.md)
- **PRD Reference**: PRD §Exercise Library
- **TDD Reference**: TDD §Exercise Library

---

**Last Updated**: 2026-12-28
