# US-2.5-AC01: Exercise Selector Display

---

**AC ID**: US-2.5-AC01  
**Story ID**: [US-2.5](../d.User_stories/US-2.5-exercise-selector.md)  
**Status**: Verified  
**Priority**: Medium  
**Test Method**: E2E  
**Created**: 2025-01-21  
**Updated**: 2025-12-14  
**Completed**: 2025-12-14

---

## Criterion

Exercise selector in Planner and Logger displays user's personal exercises, global exercises, and public exercises; archived exercises are excluded.

**SMART Criteria Checklist**:

- **Specific**: Clear display requirements and exclusions
- **Measurable**: Correct exercises displayed, archived excluded
- **Achievable**: Standard selector pattern
- **Relevant**: Core functionality for exercise selection
- **Time-bound**: N/A

## Test Method

E2E tests verify selector display.

## Evidence Required

- `tests/backend/integration/global-exercises.integration.test.ts`: "offers athletes their own, global and public exercises, but no archived or private ones (#289)"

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
