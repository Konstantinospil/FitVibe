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
**I want** to build sessions from saved workouts, and workouts from exercises  
**So that** I define a workout or session once and use it wherever I need it

## Description

A workout holds exercises, a session holds workouts, and a program holds sessions. Workouts and sessions have versions, so a change affects only new uses. This replaces saved workouts ([US-4.6](./US-4.6-reusable-workouts.md)) and comes before the program wizard ([US-4.7](./US-4.7-training-programs.md)). Decision: [ADR-082](../../2.Technical_Design_Document/2.f.Architectural_Decision_Documentation/ADR-082-four-training-levels-with-versions.md). Feature: [Program planner](../../7.Features/program-planner.md). Issue: [#821](https://github.com/Konstantinospil/FitVibe/issues/821).

## Related Acceptance Criteria

- [US-4.10-AC01](../e.Acceptance_Criteria/US-4.10-AC01.md): Build a session from workouts
- [US-4.10-AC02](../e.Acceptance_Criteria/US-4.10-AC02.md): Changes affect only new uses
- [US-4.10-AC03](../e.Acceptance_Criteria/US-4.10-AC03.md): Calendar sessions keep their own copy
- [US-4.10-AC04](../e.Acceptance_Criteria/US-4.10-AC04.md): Existing workouts are kept
- [US-4.10-AC05](../e.Acceptance_Criteria/US-4.10-AC05.md): Use someone else's session

## Dependencies

### Story Dependencies

- [US-4.6: Reusable Workouts](../d.User_stories/US-4.6-reusable-workouts.md): the workouts to move

## Technical Notes

- Data model and migration: ADR-082 §6 and §7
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
