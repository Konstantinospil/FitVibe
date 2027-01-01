# US-2.11: What an Exercise Is

---

**Story ID**: US-2.11  
**Epic ID**: [E2](../b.Epics/E2-exercise-library.md)  
**Title**: What an Exercise Is  
**Status**: Open  
**Story Points**: 13  
**Priority**: Medium  
**Created**: 2026-12-30  
**Updated**: 2026-12-31

---

## User Story

**As an** athlete  
**I want** every exercise to know how it is measured and what it trains  
**So that** I am asked only for values that make sense, and find the exercises I need

## Description

An exercise is a way to move or progress. It has one of four types, a main and a second Vibe, a main and an auxiliary body part, and equipment. Decision: [ADR-085](../../2.Technical_Design_Document/2.f.Architectural_Decision_Documentation/ADR-085-what-an-exercise-is.md). Screens and rules: [Exercises](../../7.Features/exercises.md).

## Related Acceptance Criteria

- [US-2.11-AC01](../e.Acceptance_Criteria/US-2.11-AC01.md): Four types
- [US-2.11-AC02](../e.Acceptance_Criteria/US-2.11-AC02.md): Vibes and body parts
- [US-2.11-AC03](../e.Acceptance_Criteria/US-2.11-AC03.md): Find by filter
- [US-2.11-AC04](../e.Acceptance_Criteria/US-2.11-AC04.md): The new global exercises
- [US-2.11-AC05](../e.Acceptance_Criteria/US-2.11-AC05.md): No calories on an exercise

## Dependencies

### Story Dependencies

- [US-2.8: Public Exercises and Reports](../d.User_stories/US-2.8-public-exercises-and-reports.md): the purge runs in the same step
- [US-2.10: Editors That Fit the Exercise](../d.User_stories/US-2.10-editors-that-fit-the-exercise.md): uses the types

## Technical Notes

- Data model: ADR-085, Consequences. One shared table of the four types drives the API checks and every form
- PR #823 (distance units) stays: the exercise's distance profile chooses between km and m
- The second Vibe has a weight of 0.5
- The body map comes first and works with today's muscle groups
- Trainers and legal officers are consulted before release

## Definition of Done

- [ ] All acceptance criteria met
- [ ] Code implemented and reviewed
- [ ] Tests written and passing (≥80% coverage)
- [ ] Documentation updated
- [ ] Evidence collected for all ACs

---

**Last Updated**: 2026-12-31
