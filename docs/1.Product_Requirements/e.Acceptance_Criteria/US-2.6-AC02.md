# US-2.6-AC02: Exercise Integration Tests

---

**AC ID**: US-2.6-AC02  
**Story ID**: [US-2.6](../d.User_stories/US-2.6-exercise-testing.md)  
**Status**: Verified  
**Priority**: Medium  
**Test Method**: Integration  
**Created**: 2025-01-21  
**Updated**: 2025-12-14  
**Completed**: 2025-12-14

---

## Criterion

Integration tests verify exercise creation, editing, archival, search, and access control scenarios.

**SMART Criteria Checklist**:

- **Specific**: Clear test areas (creation, editing, archival, search, access control)
- **Measurable**: Integration test results
- **Achievable**: Standard integration testing
- **Relevant**: Ensures API functionality
- **Time-bound**: N/A

## Test Method

Integration tests verify API endpoints and flows.

## Evidence Required

- `tests/backend/integration/global-exercises.integration.test.ts`: "edits and archives, and records every change"; "answers 403 when an athlete tries to create, edit or archive one"
- `tests/backend/integration/exercise-name-uniqueness.integration.test.ts`: "answers 409 when only the index notices the duplicate"

## Verification

Verified on 2026-12-28 against [CI run 52328258659](https://github.com/Konstantinospil/FitVibe/actions/runs/52328258659) (pull request #809 at `d22f8cbd`, all jobs green), with the tests named above.

## Related Artifacts

- **Story**: [US-2.6](../d.User_stories/US-2.6-exercise-testing.md)
- **Epic**: [E2](../b.Epics/E2-exercise-library.md)
- **Requirement**: [FR-010](../a.Requirements/FR-010-exercise-library.md)
- **PRD Reference**: PRD §Exercise Library
- **TDD Reference**: TDD §Exercise Library

---

**Last Updated**: 2026-12-28
