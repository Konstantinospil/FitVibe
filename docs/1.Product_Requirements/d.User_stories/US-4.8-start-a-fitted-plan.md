# US-4.8: Start a Fitted Plan

---

**Story ID**: US-4.8  
**Epic ID**: [E4](../b.Epics/E4-planner-completion.md)  
**Title**: Start a Fitted Plan  
**Status**: Open  
**Story Points**: 8  
**Priority**: Medium  
**Created**: 2026-12-30  
**Updated**: 2026-12-30

---

## User Story

**As an** athlete  
**I want** to start a program that is fitted to my level, dates and training days  
**So that** I get a plan that suits me and ends on the day of my goal, without planning every session by hand

## Description

**Start** replaces **Activate** ([US-4.2](./US-4.2-plan-activation-progress.md)). The athlete chooses dates, training days and a usual time; the app suggests a variant and a starting load, fits the program's weeks into the dates and shows a preview. After confirmation, all sessions are in the calendar. Decision: [ADR-081](../../2.Technical_Design_Document/2.f.Architectural_Decision_Documentation/ADR-081-training-programs-fitted-to-the-athlete.md). Issue: [#821](https://github.com/Konstantinospil/FitVibe/issues/821).

## Related Acceptance Criteria

- [US-4.8-AC01](../e.Acceptance_Criteria/US-4.8-AC01.md): Level and training days
- [US-4.8-AC02](../e.Acceptance_Criteria/US-4.8-AC02.md): Fit the weeks
- [US-4.8-AC03](../e.Acceptance_Criteria/US-4.8-AC03.md): Agree to a shorter plan
- [US-4.8-AC04](../e.Acceptance_Criteria/US-4.8-AC04.md): Preview and start
- [US-4.8-AC05](../e.Acceptance_Criteria/US-4.8-AC05.md): Custom plans and existing plans

## Dependencies

### Story Dependencies

- [US-4.7: Training Programs](../d.User_stories/US-4.7-training-programs.md): the programs to start
- [US-4.3: Drag-and-Drop Scheduling](../d.User_stories/US-4.3-drag-and-drop-scheduling.md): the overlap rule

## Technical Notes

- The fitting rule is a pure function; the appendix of [ADR-082](../../2.Technical_Design_Document/2.f.Architectural_Decision_Documentation/ADR-082-four-training-levels-with-versions.md) has the reference implementation
- A coach should review the load values before release
- Keep the time zone and daylight-saving handling of today's activation
- `POST /plans/:id/activate` and the first-week rule are removed; US-4.2 becomes Superseded with that change

## Definition of Done

- [ ] All acceptance criteria met
- [ ] Code implemented and reviewed
- [ ] Tests written and passing (≥80% coverage)
- [ ] Documentation updated
- [ ] Evidence collected for all ACs

---

**Last Updated**: 2026-12-30
