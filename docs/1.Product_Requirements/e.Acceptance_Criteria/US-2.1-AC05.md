# US-2.1-AC05: Exercise Name Uniqueness

---

**AC ID**: US-2.1-AC05  
**Story ID**: [US-2.1](../d.User_stories/US-2.1-exercise-crud.md)  
**Status**: Verified  
**Priority**: Medium  
**Test Method**: Unit + API negative  
**Created**: 2025-01-21  
**Updated**: 2026-12-27  
**Completed**: 2025-12-14

---

## Criterion

Exercise name uniqueness enforced per owner: a unique index on the owner and the normalized name (no outer spaces, capital letters ignored) covers all exercises that aren't archived, and global exercises count as one owner; duplicate names are rejected with `409 EXERCISE_DUPLICATE`, also when two requests arrive at the same time. The name of an archived exercise can be used again (ADR-072).

**SMART Criteria Checklist**:

- **Specific**: Clear uniqueness rule and error response
- **Measurable**: 409 status code for duplicates
- **Achievable**: Standard uniqueness constraint
- **Relevant**: Prevents duplicate exercise names per user
- **Time-bound**: N/A

## Test Method

Unit tests for validation logic and API negative tests for error responses.

## Evidence Required

- `tests/backend/integration/exercise-name-uniqueness.integration.test.ts`: "lets one of several simultaneous creates win for an athlete and for the global exercises"; "frees the name of an archived exercise"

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
