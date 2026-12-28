# US-2.6-AC01: Exercise Unit Test Coverage

---

**AC ID**: US-2.6-AC01  
**Story ID**: [US-2.6](../d.User_stories/US-2.6-exercise-testing.md)  
**Status**: Verified  
**Priority**: Medium  
**Test Method**: Unit  
**Created**: 2025-01-21  
**Updated**: 2025-12-14  
**Completed**: 2025-12-14

---

## Criterion

Unit tests cover exercise CRUD operations, archival, visibility model, and uniqueness constraints with ≥90% code coverage.

**SMART Criteria Checklist**:

- **Specific**: Clear test coverage areas and coverage target
- **Measurable**: ≥90% code coverage
- **Achievable**: Realistic coverage target
- **Relevant**: Ensures code quality and reliability
- **Time-bound**: N/A

## Test Method

Unit tests verify business logic coverage.

## Evidence Required

- `tests/backend/modules/exercises/exercise.service.test.ts`: "should archive exercise successfully"; "should throw error when name is duplicate"

## Verification

Verified on 2026-12-28 against [CI run 52328258659](https://github.com/Konstantinospil/FitVibe/actions/runs/52328258659) (pull request #809 at `d22f8cbd`, all jobs green), with the tests named above. The exercises module had 90.03 % line coverage when it was measured on 27 December 2026.

## Related Artifacts

- **Story**: [US-2.6](../d.User_stories/US-2.6-exercise-testing.md)
- **Epic**: [E2](../b.Epics/E2-exercise-library.md)
- **Requirement**: [FR-010](../a.Requirements/FR-010-exercise-library.md)
- **PRD Reference**: PRD §Exercise Library
- **TDD Reference**: TDD §Exercise Library

---

**Last Updated**: 2026-12-28
