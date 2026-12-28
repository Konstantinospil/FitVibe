# US-2.3-AC01: Exercise Snapshot on Use

---

**AC ID**: US-2.3-AC01  
**Story ID**: [US-2.3](../d.User_stories/US-2.3-exercise-snapshots.md)  
**Status**: Verified  
**Priority**: Medium  
**Test Method**: Integration  
**Created**: 2025-01-21  
**Updated**: 2025-12-14  
**Completed**: 2025-12-14

---

## Criterion

When an exercise is used in a session, exercise name is stored as snapshot in session_exercises.exercise_name field; snapshot persists even if exercise is later modified or archived.

**SMART Criteria Checklist**:

- **Specific**: Clear snapshot mechanism and persistence requirement
- **Measurable**: Snapshot stored in session_exercises.exercise_name
- **Achievable**: Standard snapshot pattern
- **Relevant**: Preserves historical accuracy
- **Time-bound**: N/A

## Test Method

Integration tests verify snapshot creation and persistence.

## Evidence Required

- `tests/backend/integration/exercise-snapshots.integration.test.ts`: "should store exercise name snapshot when exercise is added to session"; "should preserve exercise name snapshot when exercise is modified"; "should preserve exercise name snapshot when exercise is archived"

## Verification

Verified on 2026-12-28 against [CI run 52328258659](https://github.com/Konstantinospil/FitVibe/actions/runs/52328258659) (pull request #809 at `d22f8cbd`, all jobs green), with the tests named above.

## Related Artifacts

- **Story**: [US-2.3](../d.User_stories/US-2.3-exercise-snapshots.md)
- **Epic**: [E2](../b.Epics/E2-exercise-library.md)
- **Requirement**: [FR-010](../a.Requirements/FR-010-exercise-library.md)
- **PRD Reference**: PRD §Exercise Library
- **TDD Reference**: TDD §Exercise Library

---

**Last Updated**: 2026-12-28
