# US-4.10: Exercise, Workout, Session and Program

---

**Story ID**: US-4.10  
**Epic ID**: [E4](../b.Epics/E4-planner-completion.md)  
**Title**: Exercise, Workout, Session and Program  
**Status**: Open  
**Story Points**: 13  
**Priority**: Medium  
**Created**: 2026-12-30  
**Updated**: 2026-12-30

---

## User Story

**As an** athlete  
**I want** to save workouts built from exercises, and to build a program's sessions from them  
**So that** I define a workout once and use it wherever I need it

## Description

A workout holds exercises, a session holds workouts, and a program holds sessions. Workouts have versions, so a change affects only new uses. Sessions belong to a program or the calendar and aren't saved in the Library. This replaces saved workouts ([US-4.6](./US-4.6-reusable-workouts.md)) and comes before the program wizard ([US-4.7](./US-4.7-training-programs.md)). Decision: [ADR-082](../../2.Technical_Design_Document/2.f.Architectural_Decision_Documentation/ADR-082-four-training-levels-with-versions.md). Feature: [Program planner](../../7.Features/program-planner.md). Issue: [#821](https://github.com/Konstantinospil/FitVibe/issues/821).

## Related Acceptance Criteria

- [US-4.10-AC01](../e.Acceptance_Criteria/US-4.10-AC01.md): Build workouts and sessions
- [US-4.10-AC02](../e.Acceptance_Criteria/US-4.10-AC02.md): Changes affect only new uses
- [US-4.10-AC03](../e.Acceptance_Criteria/US-4.10-AC03.md): Calendar sessions keep their own copy
- [US-4.10-AC04](../e.Acceptance_Criteria/US-4.10-AC04.md): Existing workouts are removed
- [US-4.10-AC05](../e.Acceptance_Criteria/US-4.10-AC05.md): Use a session from the calendar or the feed

## Dependencies

### Story Dependencies

- [US-4.6: Reusable Workouts](../d.User_stories/US-4.6-reusable-workouts.md): the saved workouts it replaces

## Technical Notes

- Data model: ADR-082 §6; existing workouts: ADR-082 §7 and ADR-084 §3
- Definitions and calendar copies share their target columns, validation and limits
- US-4.6 becomes Superseded with this change

## Definition of Done

- [ ] All acceptance criteria met
- [ ] Code implemented and reviewed
- [ ] Tests written and passing (≥80% coverage)
- [ ] Documentation updated
- [ ] Evidence collected for all ACs

---

**Last Updated**: 2026-12-30
