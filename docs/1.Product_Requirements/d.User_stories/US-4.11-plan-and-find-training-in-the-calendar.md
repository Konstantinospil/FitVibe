# US-4.11: Plan and Find Training in the Calendar

---

**Story ID**: US-4.11  
**Epic ID**: [E4](../b.Epics/E4-planner-completion.md)  
**Title**: Plan and Find Training in the Calendar  
**Status**: Open  
**Story Points**: 13  
**Priority**: Medium  
**Created**: 2026-12-30  
**Updated**: 2026-12-30

---

## User Story

**As an** athlete  
**I want** to plan at the right time, move sessions easily and find earlier training  
**So that** the calendar shows what I will do and what I did

## Description

The Calendar asks for a time, marks planned days, filters by body part, type of workout or exercise, and always starts a workout now. Decision: [ADR-084](../../2.Technical_Design_Document/2.f.Architectural_Decision_Documentation/ADR-084-library-nods-calendar-and-live-workout.md). Screens and rules: [Calendar](../../7.Features/calendar.md).

## Related Acceptance Criteria

- [US-4.11-AC01](../e.Acceptance_Criteria/US-4.11-AC01.md): Time and length
- [US-4.11-AC02](../e.Acceptance_Criteria/US-4.11-AC02.md): No overlaps
- [US-4.11-AC03](../e.Acceptance_Criteria/US-4.11-AC03.md): Planned days are marked
- [US-4.11-AC04](../e.Acceptance_Criteria/US-4.11-AC04.md): Filter
- [US-4.11-AC05](../e.Acceptance_Criteria/US-4.11-AC05.md): Reschedule
- [US-4.11-AC06](../e.Acceptance_Criteria/US-4.11-AC06.md): Start now
- [US-4.11-AC07](../e.Acceptance_Criteria/US-4.11-AC07.md): History

## Dependencies

### Story Dependencies

- [US-4.3: Drag-and-Drop Scheduling](../d.User_stories/US-4.3-drag-and-drop-scheduling.md): moving sessions
- [US-13.3: Keyboard Alternatives for Dragging](../d.User_stories/US-13.3-dragging-alternatives.md): moving without dragging
- [US-25.4: See My Days in the Calendar](../d.User_stories/US-25.4-see-my-days-in-the-calendar.md): the ways to mark days

## Technical Notes

- `planned_duration_min` loses its limits of 5 and 720; only values below 1 are refused
- The Body area marks and their part of `GET /sessions/marks` are removed

## Definition of Done

- [ ] All acceptance criteria met
- [ ] Code implemented and reviewed
- [ ] Tests written and passing (≥80% coverage)
- [ ] Documentation updated
- [ ] Evidence collected for all ACs

---

**Last Updated**: 2026-12-30
