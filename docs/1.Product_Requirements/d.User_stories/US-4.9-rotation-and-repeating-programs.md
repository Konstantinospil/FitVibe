# US-4.9: Rotation and Repeating Programs

---

**Story ID**: US-4.9  
**Epic ID**: [E4](../b.Epics/E4-planner-completion.md)  
**Title**: Rotation and Repeating Programs  
**Status**: Open  
**Story Points**: 5  
**Priority**: Medium  
**Created**: 2026-12-30  
**Updated**: 2026-12-30

---

## User Story

**As an** athlete  
**I want** to follow programs that progress per session, such as 5x5, or repeat the same sessions  
**So that** training without a target date is planned for me too

## Description

A rotation program alternates a few sessions (A, B) and gets harder after each completed one. A repeating program plans the same sessions daily or weekly. Neither is fitted to a duration. Built after [US-4.8](./US-4.8-start-a-fitted-plan.md). Decision: [ADR-081](../../2.Technical_Design_Document/2.f.Architectural_Decision_Documentation/ADR-081-training-programs-fitted-to-the-athlete.md). Issue: [#821](https://github.com/Konstantinospil/FitVibe/issues/821).

## Related Acceptance Criteria

- [US-4.9-AC01](../e.Acceptance_Criteria/US-4.9-AC01.md): Rotation programs
- [US-4.9-AC02](../e.Acceptance_Criteria/US-4.9-AC02.md): Repeating programs

## Dependencies

### Story Dependencies

- [US-4.8: Start a Fitted Plan](../d.User_stories/US-4.8-start-a-fitted-plan.md): starting a program

## Technical Notes

- Rotation sessions have no `week_number`; `progression` holds the step (ADR-081 §8)

## Definition of Done

- [ ] All acceptance criteria met
- [ ] Code implemented and reviewed
- [ ] Tests written and passing (≥80% coverage)
- [ ] Documentation updated
- [ ] Evidence collected for all ACs

---

**Last Updated**: 2026-12-30
