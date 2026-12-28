# US-5.7: Correct a Finished Workout

---

**Story ID**: US-5.7  
**Epic ID**: [E5](../b.Epics/E5-logging-and-import.md)  
**Title**: Correct a Finished Workout  
**Status**: Progressing  
**Story Points**: 5  
**Priority**: High  
**Created**: 2026-12-28  
**Updated**: 2026-12-28

---

## User Story

**As an** athlete  
**I want** to correct a workout that I have already finished  
**So that** a typing error or a forgotten set doesn't stay in my history, points and records

## Description

From a completed workout, the athlete opens a page with everything that was recorded. They change values, mark planned sets as done or not done, add or remove sets and exercises, and correct the day, start time and length. All changes are saved together, and the points are recalculated.

## Related Acceptance Criteria

- [US-5.7-AC01](../e.Acceptance_Criteria/US-5.7-AC01.md): Corrected in one step
- [US-5.7-AC02](../e.Acceptance_Criteria/US-5.7-AC02.md): Planned work stays
- [US-5.7-AC03](../e.Acceptance_Criteria/US-5.7-AC03.md): Correct a workout in the app

## Dependencies

- [FR-005: Logging & Import](../a.Requirements/FR-005-logging-and-import.md)
- [US-5.1: Manual Logging](./US-5.1-manual-logging.md)
- ADR-029 (completed workouts are stable), ADR-073 (decision)

## Definition of Done

- [ ] All acceptance criteria verified with CI evidence
- [x] Code implemented (server and app)
- [x] Integration, component and browser tests written

---

**Last Updated**: 2026-12-28
