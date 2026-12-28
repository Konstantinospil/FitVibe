# US-2.5-AC02: Exercise Selector Search

---

**AC ID**: US-2.5-AC02  
**Story ID**: [US-2.5](../d.User_stories/US-2.5-exercise-selector.md)  
**Status**: Verified  
**Priority**: Medium  
**Test Method**: E2E  
**Created**: 2025-01-21  
**Updated**: 2026-12-28  
**Completed**: 2025-12-14

---

## Criterion

Exercise selector supports search by name and description, without filters (ADR-072; the Library has filters); selected exercise is added to session with proper reference.

**SMART Criteria Checklist**:

- **Specific**: Clear search capability and selection behavior
- **Measurable**: Search works, exercise added with reference
- **Achievable**: Standard selector pattern
- **Relevant**: Enhances exercise selection usability
- **Time-bound**: N/A

## Test Method

E2E tests verify selector search and selection.

## Evidence Required

- `tests/frontend/e2e/smoke.spec.cjs`: "[E2E-SMOKE-005]"
- `tests/frontend/components/WorkoutEditor.test.tsx`: "searches the exercise catalog within the API limit and adds a matching exercise"

## Verification

Verified on 2026-12-28 against [CI run 52328258659](https://github.com/Konstantinospil/FitVibe/actions/runs/52328258659) (pull request #809 at `d22f8cbd`, all jobs green), with the tests named above.

## Related Artifacts

- **Story**: [US-2.5](../d.User_stories/US-2.5-exercise-selector.md)
- **Epic**: [E2](../b.Epics/E2-exercise-library.md)
- **Requirement**: [FR-010](../a.Requirements/FR-010-exercise-library.md)
- **PRD Reference**: PRD §Exercise Library
- **TDD Reference**: TDD §Exercise Library

---

**Last Updated**: 2026-12-28
