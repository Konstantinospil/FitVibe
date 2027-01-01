# US-4.6: Reusable Workouts

---

**Story ID**: US-4.6  
**Epic ID**: [E4](../b.Epics/E4-planner-completion.md)  
**Title**: Reusable Workouts  
**Status**: Progressing  
**Story Points**: 5  
**Priority**: Medium  
**Created**: 2026-12-04  
**Updated**: 2026-12-04

---

> **To be replaced (2026-12-30):** [ADR-082](../../2.Technical_Design_Document/2.f.Architectural_Decision_Documentation/ADR-082-four-training-levels-with-versions.md) separates workouts and sessions, and the Library is emptied (ADR-084). This story describes the app until [US-4.10](./US-4.10-four-training-levels.md) is built; then it becomes Superseded.

## User Story

**As an** athlete  
**I want** to save a session as a reusable workout, find my workouts and public ones in the Library, and plan or start one in a single step  
**So that** I can repeat good training without rebuilding it, and try what other athletes have shared

## Description

A workout is a named pointer to the planned structure of one of the athlete's own sessions: its exercises, each set's planned values and its blocks ([ADR-052](../../2.Technical_Design_Document/2.f.Architectural_Decision_Documentation/ADR-052-reusable-workouts.md)). It holds no exercises of its own. Athletes save one on purpose with **Save as workout** on the session page; it is private until they make it public. The Library gets a **Workouts** tab with three lists, **My workouts**, **Global** ([ADR-086](../../2.Technical_Design_Document/2.f.Architectural_Decision_Documentation/ADR-086-global-workouts-and-calories.md)) and **Public**, and each workout can be planned at a chosen time or started now. A public workout shows only its planned structure, never what its owner actually did.

## Related Acceptance Criteria

- [US-4.6-AC01](../e.Acceptance_Criteria/US-4.6-AC01.md): Save a session as a workout
- [US-4.6-AC02](../e.Acceptance_Criteria/US-4.6-AC02.md): Mine and Public lists, and their privacy rules
- [US-4.6-AC03](../e.Acceptance_Criteria/US-4.6-AC03.md): Plan or start a workout
- [US-4.6-AC04](../e.Acceptance_Criteria/US-4.6-AC04.md): Manage and archive workouts
- [US-4.6-AC05](../e.Acceptance_Criteria/US-4.6-AC05.md): Global workouts

## Dependencies

### Story Dependencies

- [US-4.1: Plan CRUD](../d.User_stories/US-4.1-plan-crud.md): planned sessions and their structure
- [US-4.3: Drag-and-Drop Scheduling](../d.User_stories/US-4.3-drag-and-drop-scheduling.md): the schedule-conflict rule

## Technical Notes

- `workout_templates` (owner, source session, name, visibility, archived) and `sessions.template_id`; at most one active workout per source session
- Planning reuses the session copy (`cloneOne`) without actuals
- Favourites, duration and intensity filters, ratings and tags are in the parking lot (ADR-052)

## Test Strategy

- Integration tests against Postgres for the API and its privacy rules
- Component tests for the Library Workouts tab, Save as workout and the discard warning

## Definition of Done

- [ ] All acceptance criteria met (US-4.6-AC05 is built and not verified yet)
- [x] Code implemented and reviewed
- [x] Tests written and passing (≥80% coverage)
- [x] Documentation updated
- [x] Evidence collected for all ACs

---

**Last Updated**: 2026-12-28
**Next Review**: when the reusable-workouts evidence has passed in CI on `feature`
