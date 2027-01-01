# US-5.8: One Session at a Time

---

**Story ID**: US-5.8  
**Epic ID**: [E5](../b.Epics/E5-logging-and-import.md)  
**Title**: One Session at a Time  
**Status**: Open  
**Story Points**: 3  
**Priority**: Medium  
**Created**: 2026-12-30  
**Updated**: 2026-12-30

---

## User Story

**As an** athlete  
**I want** to have only one session running  
**So that** my training is recorded where it belongs

## Description

Only one session can be in progress. Starting another one asks whether to stop the current session. Decision: [ADR-084](../../2.Technical_Design_Document/2.f.Architectural_Decision_Documentation/ADR-084-library-nods-calendar-and-live-workout.md). Screens and rules: [Live workout](../../7.Features/live-workout.md).

## Related Acceptance Criteria

- [US-5.8-AC01](../e.Acceptance_Criteria/US-5.8-AC01.md): Second start refused
- [US-5.8-AC02](../e.Acceptance_Criteria/US-5.8-AC02.md): Stop and start

## Dependencies

### Story Dependencies

- [US-5.1: Manual Logging](../d.User_stories/US-5.1-manual-logging.md): recording a workout

## Technical Notes

- A partial unique index on the owner of sessions in progress keeps the rule safe for simultaneous requests
- The choice between several running workouts on `/start` is removed

## Definition of Done

- [ ] All acceptance criteria met
- [ ] Code implemented and reviewed
- [ ] Tests written and passing (≥80% coverage)
- [ ] Documentation updated
- [ ] Evidence collected for all ACs

---

**Last Updated**: 2026-12-30
