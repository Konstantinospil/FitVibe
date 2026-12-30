# US-4.7: Training Programs

---

**Story ID**: US-4.7  
**Epic ID**: [E4](../b.Epics/E4-planner-completion.md)  
**Title**: Training Programs  
**Status**: Progressing  
**Story Points**: 8  
**Priority**: Medium  
**Created**: 2026-12-30  
**Updated**: 2026-12-30

---

## User Story

**As an** athlete  
**I want** to create training programs with phases, weeks and variants, and to share them  
**So that** I can write down a whole training build-up once and use it again, or let others use it

## Description

A program describes training without dates: "Marathon", with variants such as 12 weeks with 3 or 4 sessions per week. Each session points to a saved workout ([US-4.6](./US-4.6-reusable-workouts.md)) and adds a load factor. Every athlete can create programs; they are private until made public. This story covers duration-based programs; rotation and repeating ones follow in [US-4.9](./US-4.9-rotation-and-repeating-programs.md). Decision: [ADR-081](../../2.Technical_Design_Document/2.f.Architectural_Decision_Documentation/ADR-081-training-programs-fitted-to-the-athlete.md). Issue: [#821](https://github.com/Konstantinospil/FitVibe/issues/821).

## Related Acceptance Criteria

- [US-4.7-AC01](../e.Acceptance_Criteria/US-4.7-AC01.md): Create a program
- [US-4.7-AC02](../e.Acceptance_Criteria/US-4.7-AC02.md): Visibility and privacy
- [US-4.7-AC03](../e.Acceptance_Criteria/US-4.7-AC03.md): Edit and archive

## Dependencies

### Story Dependencies

- [US-4.6: Reusable Workouts](../d.User_stories/US-4.6-reusable-workouts.md): the workouts a program uses

## Technical Notes

- The program editor needs its own mobile design before the build: entering many different weeks on a phone is the largest part
- Tables `programs`, `program_variants`, `program_phases` and `program_sessions` (ADR-081 §8)

## Progress

- **2026-12-30 (2.6.1):** the server part is built: tables, `/api/v1/programs`, privacy, the protection of used workouts, data export and account deletion. Tests: `tests/backend/integration/programs.integration.test.ts`
- **Open:** the Programs tab, the program editor and their mobile design

## Definition of Done

- [ ] All acceptance criteria met
- [ ] Code implemented and reviewed
- [ ] Tests written and passing (≥80% coverage)
- [ ] Documentation updated
- [ ] Evidence collected for all ACs

---

**Last Updated**: 2026-12-30
