# US-4.7: Training Programs

---

**Story ID**: US-4.7  
**Epic ID**: [E4](../b.Epics/E4-planner-completion.md)  
**Title**: Training Programs  
**Status**: Progressing  
**Story Points**: 13  
**Priority**: Medium  
**Created**: 2026-12-30  
**Updated**: 2026-12-30

---

## User Story

**As an** athlete  
**I want** to create training programs with phases, weeks and variants, and to share them  
**So that** I can write down a whole training build-up once and use it again, or let others use it

## Description

A program describes training without dates: "Marathon", with variants such as 12 weeks with 3 or 4 sessions per week. The athlete builds it in a wizard with one tab per week, adds new sessions, or copies of sessions from the calendar or the feed, to days ([US-4.10](./US-4.10-four-training-levels.md)), and sets the weekly load. Every athlete can create programs; they are private until made public. This story covers programs by weeks; rotation and repeating ones follow in [US-4.9](./US-4.9-rotation-and-repeating-programs.md). Decisions: [ADR-081](../../2.Technical_Design_Document/2.f.Architectural_Decision_Documentation/ADR-081-training-programs-fitted-to-the-athlete.md), [ADR-082](../../2.Technical_Design_Document/2.f.Architectural_Decision_Documentation/ADR-082-four-training-levels-with-versions.md). Screens and rules: [Program planner](../../7.Features/program-planner.md). Issue: [#821](https://github.com/Konstantinospil/FitVibe/issues/821).

## Related Acceptance Criteria

- [US-4.7-AC01](../e.Acceptance_Criteria/US-4.7-AC01.md): Create a program
- [US-4.7-AC02](../e.Acceptance_Criteria/US-4.7-AC02.md): Visibility and privacy
- [US-4.7-AC03](../e.Acceptance_Criteria/US-4.7-AC03.md): Edit and archive
- [US-4.7-AC04](../e.Acceptance_Criteria/US-4.7-AC04.md): Wizard and drafts
- [US-4.7-AC05](../e.Acceptance_Criteria/US-4.7-AC05.md): Weekly load
- [US-4.7-AC06](../e.Acceptance_Criteria/US-4.7-AC06.md): Workouts a program can use

## Dependencies

### Story Dependencies

- [US-4.10: Exercise, Workout, Session and Program](../d.User_stories/US-4.10-four-training-levels.md): the workouts that a program's sessions use

## Technical Notes

- Data model: ADR-082 §6. Days, week kinds and the weekly load change the tables of PR #822 before it is merged
- The default of 10% and the warning at 25% are configured values

## Progress

- **2026-12-30 (2.6.1):** a first server part is built in PR #822: tables, `/api/v1/programs`, privacy, data export and account deletion. Tests: `tests/backend/integration/programs.integration.test.ts`
- **2027-01-01:** programs can use other athletes' public workouts and global ones, as copies ([ADR-086](../../2.Technical_Design_Document/2.f.Architectural_Decision_Documentation/ADR-086-global-workouts-and-calories.md) §4)
- **To change (ADR-082):** sessions of the program instead of workouts, days, different weeks, optional phases, weekly load and drafts. The rule that a used workout can't be removed goes away
- **Open:** the wizard and the Programs tab

## Definition of Done

- [ ] All acceptance criteria met
- [ ] Code implemented and reviewed
- [ ] Tests written and passing (≥80% coverage)
- [ ] Documentation updated
- [ ] Evidence collected for all ACs

---

**Last Updated**: 2026-12-30
