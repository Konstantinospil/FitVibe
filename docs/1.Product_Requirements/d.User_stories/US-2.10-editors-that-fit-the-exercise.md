# US-2.10: Editors That Fit the Exercise

---

**Story ID**: US-2.10  
**Epic ID**: [E2](../b.Epics/E2-exercise-library.md)  
**Title**: Editors That Fit the Exercise  
**Status**: Open  
**Story Points**: 8  
**Priority**: Medium  
**Created**: 2026-12-30  
**Updated**: 2026-12-30

---

## User Story

**As an** athlete  
**I want** to be asked only for values that make sense for an exercise  
**So that** I can build a workout quickly

## Description

The editors for exercises, workouts, sessions and programs share one design. The workout editor asks for load and repetitions for strength, and for distance or duration for exercises measured that way. Decision: [ADR-084](../../2.Technical_Design_Document/2.f.Architectural_Decision_Documentation/ADR-084-library-nods-calendar-and-live-workout.md). Screens and rules: [Library](../../7.Features/library.md).

## Related Acceptance Criteria

- [US-2.10-AC01](../e.Acceptance_Criteria/US-2.10-AC01.md): Fields fit the exercise
- [US-2.10-AC02](../e.Acceptance_Criteria/US-2.10-AC02.md): Edit and remove any exercise
- [US-2.10-AC03](../e.Acceptance_Criteria/US-2.10-AC03.md): One design
- [US-2.10-AC04](../e.Acceptance_Criteria/US-2.10-AC04.md): Clear messages

## Dependencies

### Story Dependencies

- [US-2.8: Public Exercises and Reports](../d.User_stories/US-2.8-public-exercises-and-reports.md): public exercises
- [US-4.10: Exercise, Workout, Session and Program](../d.User_stories/US-4.10-four-training-levels.md): workouts and sessions

## Technical Notes

- The type of the exercise decides which values it asks for (ADR-085, US-2.11)
- PR #820 (distance) and PR #823 (distance units) are first steps

## Definition of Done

- [ ] All acceptance criteria met
- [ ] Code implemented and reviewed
- [ ] Tests written and passing (≥80% coverage)
- [ ] Documentation updated
- [ ] Evidence collected for all ACs

---

**Last Updated**: 2026-12-30
