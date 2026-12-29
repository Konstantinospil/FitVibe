# US-2.1-AC03: Exercise Archival

---

**AC ID**: US-2.1-AC03  
**Story ID**: [US-2.1](../d.User_stories/US-2.1-exercise-crud.md)  
**Status**: Verified  
**Priority**: Medium  
**Test Method**: Integration + E2E  
**Created**: 2025-01-21  
**Updated**: 2025-12-14  
**Completed**: 2025-12-14

---

## Criterion

Exercises can be archived (soft delete) via DELETE /api/v1/exercises/:id; archived exercises have archived_at timestamp set; they are hidden from selectors but retained in database.

**SMART Criteria Checklist**:

- **Specific**: Clear archival mechanism and behavior
- **Measurable**: archived_at timestamp set, hidden from selectors
- **Achievable**: Standard soft-delete pattern
- **Relevant**: Preserves data integrity and history
- **Time-bound**: N/A

## Test Method

Integration tests verify archival functionality and E2E tests verify UI behavior.

## Evidence Required

- `tests/backend/integration/global-exercises.integration.test.ts`: "offers athletes their own, global and public exercises, but no archived or private ones (#289)"
- `tests/backend/integration/exercise-name-uniqueness.integration.test.ts`: "frees the name of an archived exercise"
- `tests/frontend/pages/Library.test.tsx`: "archives after confirming and closes the dialog"

## Verification

Verified on 2026-12-28 against [CI run 52328258659](https://github.com/Konstantinospil/FitVibe/actions/runs/52328258659) (pull request #809 at `d22f8cbd`, all jobs green), with the tests named above.

## Related Artifacts

- **Story**: [US-2.1](../d.User_stories/US-2.1-exercise-crud.md)
- **Epic**: [E2](../b.Epics/E2-exercise-library.md)
- **Requirement**: [FR-010](../a.Requirements/FR-010-exercise-library.md)
- **PRD Reference**: PRD §Exercise Library
- **TDD Reference**: TDD §Exercise Library

---

**Last Updated**: 2026-12-28
