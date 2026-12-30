# US-2.9: One Library for Exercises, Workouts and Programs

---

**Story ID**: US-2.9  
**Epic ID**: [E2](../b.Epics/E2-exercise-library.md)  
**Title**: One Library for Exercises, Workouts and Programs  
**Status**: Open  
**Story Points**: 8  
**Priority**: Medium  
**Created**: 2026-12-30  
**Updated**: 2026-12-30

---

## User Story

**As an** athlete  
**I want** to find, bookmark and plan exercises, workouts and programs in one place  
**So that** I can start training without searching several pages

## Description

The Library shows exercises, workouts and programs side by side. Each list has a plus icon to add an element, and each element has its own Plan button. Decision: [ADR-084](../../2.Technical_Design_Document/2.f.Architectural_Decision_Documentation/ADR-084-library-nods-calendar-and-live-workout.md). Screens and rules: [Library](../../7.Features/library.md).

## Related Acceptance Criteria

- [US-2.9-AC01](../e.Acceptance_Criteria/US-2.9-AC01.md): Three lists
- [US-2.9-AC02](../e.Acceptance_Criteria/US-2.9-AC02.md): Plan from the Library
- [US-2.9-AC03](../e.Acceptance_Criteria/US-2.9-AC03.md): Nodded elements first

## Dependencies

### Story Dependencies

- [US-4.10: Exercise, Workout, Session and Program](../d.User_stories/US-4.10-four-training-levels.md): workouts of their own
- [US-4.7: Training Programs](../d.User_stories/US-4.7-training-programs.md): programs
- [US-3.12: One Nod That Also Bookmarks](../d.User_stories/US-3.12-one-nod-that-also-bookmarks.md): the nod as a bookmark

## Technical Notes

- Sessions aren't listed in the Library (ADR-082)
- The Bookmarks tab is removed

## Definition of Done

- [ ] All acceptance criteria met
- [ ] Code implemented and reviewed
- [ ] Tests written and passing (≥80% coverage)
- [ ] Documentation updated
- [ ] Evidence collected for all ACs

---

**Last Updated**: 2026-12-30
