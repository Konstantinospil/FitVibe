# US-2.1-AC04: Exercise Visibility Model

---

**AC ID**: US-2.1-AC04  
**Story ID**: [US-2.1](../d.User_stories/US-2.1-exercise-crud.md)  
**Status**: Verified  
**Priority**: Medium  
**Test Method**: Integration + E2E  
**Created**: 2025-01-21  
**Updated**: 2026-12-30  
**Completed**: 2025-12-14

---

## Criterion

Exercise visibility model: private (default, owner_id = user_id) or public (is_public = true); private exercises only visible to creator.

> **To be replaced:** US-2.8-AC01 replaces this criterion once built ([ADR-084](../../2.Technical_Design_Document/2.f.Architectural_Decision_Documentation/ADR-084-library-nods-calendar-and-live-workout.md)). It describes the app until then.

**SMART Criteria Checklist**:

- **Specific**: Clear visibility model and access rules
- **Measurable**: Private exercises only visible to creator
- **Achievable**: Standard visibility pattern
- **Relevant**: Privacy and sharing control
- **Time-bound**: N/A

## Test Method

Integration tests verify access control and E2E tests verify UI visibility.

## Evidence Required

- `tests/backend/integration/global-exercises.integration.test.ts`: "offers athletes their own, global and public exercises, but no archived or private ones (#289)"
- `tests/backend/modules/exercises/exercise.service.test.ts`: "should throw 404 when exercise belongs to different user"

## Verification

Verified on 2026-12-28 against [CI run 52328258659](https://github.com/Konstantinospil/FitVibe/actions/runs/52328258659) (pull request #809 at `d22f8cbd`, all jobs green), with the tests named above.

## Related Artifacts

- **Story**: [US-2.1](../d.User_stories/US-2.1-exercise-crud.md)
- **Epic**: [E2](../b.Epics/E2-exercise-library.md)
- **Requirement**: [FR-010](../a.Requirements/FR-010-exercise-library.md)
- **PRD Reference**: PRD §Exercise Library
- **TDD Reference**: TDD §Exercise Library

---

**Last Updated**: 2026-12-30
