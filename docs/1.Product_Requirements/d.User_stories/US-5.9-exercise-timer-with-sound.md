# US-5.9: Exercise Timer with Sound

---

**Story ID**: US-5.9  
**Epic ID**: [E5](../b.Epics/E5-logging-and-import.md)  
**Title**: Exercise Timer with Sound  
**Status**: Open  
**Story Points**: 5  
**Priority**: Medium  
**Created**: 2026-12-30  
**Updated**: 2026-12-30

---

## User Story

**As an** athlete  
**I want** to see and hear when the time of an exercise is up  
**So that** I don't have to watch the screen

## Description

Every exercise with a target duration counts down, not only timed rounds, and a sound marks the end. An exercise added while training records repetitions with a button and its duration by itself. Decision: [ADR-084](../../2.Technical_Design_Document/2.f.Architectural_Decision_Documentation/ADR-084-library-nods-calendar-and-live-workout.md). Screens and rules: [Live workout](../../7.Features/live-workout.md).

## Related Acceptance Criteria

- [US-5.9-AC01](../e.Acceptance_Criteria/US-5.9-AC01.md): Time left
- [US-5.9-AC02](../e.Acceptance_Criteria/US-5.9-AC02.md): Sound
- [US-5.9-AC03](../e.Acceptance_Criteria/US-5.9-AC03.md): Exercise added while training

## Dependencies

### Story Dependencies

- [US-5.1: Manual Logging](../d.User_stories/US-5.1-manual-logging.md): recording a workout

## Technical Notes

- Web apps can't play sound reliably with a locked screen or in the background; a native app or push messages would be a new decision
- Distance is typed in; the app doesn't measure it

## Definition of Done

- [ ] All acceptance criteria met
- [ ] Code implemented and reviewed
- [ ] Tests written and passing (≥80% coverage)
- [ ] Documentation updated
- [ ] Evidence collected for all ACs

---

**Last Updated**: 2026-12-30
