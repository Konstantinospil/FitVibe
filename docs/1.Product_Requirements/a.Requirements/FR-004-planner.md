# FR-004 — Planner

---

**Requirement ID**: FR-004  
**Type**: Functional Requirement  
**Title**: Planner  
**Status**: Progressing  
**Priority**: Medium  
**Gate**: SILVER  
**Owner**: ENG  
**Created**: 2025-11-21  
**Updated**: 2026-12-30

> **Reopened 2026-12-30: Done → Progressing.** Plan activation is replaced by training programs ([ADR-081](../../2.Technical_Design_Document/2.f.Architectural_Decision_Documentation/ADR-081-training-programs-fitted-to-the-athlete.md)). US-4.1 to US-4.6 stay as verified; US-4.7 to US-4.11 are open. US-4.2 becomes Superseded when US-4.8 removes Activate, and US-4.6 when [ADR-082](../../2.Technical_Design_Document/2.f.Architectural_Decision_Documentation/ADR-082-four-training-levels-with-versions.md) replaces saved workouts (US-4.10).

---

## Executive Summary

This functional requirement specifies planner capabilities that the system must provide.

Enable users to follow training programs fitted to their level, dates and training days, and to plan sessions with drag-and-drop scheduling and conflict detection.

## Business Context

- **Business Objective**: Enable users to plan training sessions with drag-and-drop scheduling and conflict detection.
- **Success Criteria**: Users can create, edit, and schedule training plans with real-time conflict detection.
- **Target Users**: Authenticated users planning workouts

## Traceability

- **PRD Reference**: PRD §Planner
- **TDD Reference**: TDD §Planner

## Functional Requirements

### Plan Management

The system shall provide training plan management with the following capabilities:

- **Plan CRUD**: Create, read, update, and delete (soft-delete) training plans
- **Progress Tracking**: Track plan completion progress (completed vs planned sessions)
- **Concurrency Control**: Last-writer-wins with ETag support for concurrent edits

### Training Programs

Added 2026-12-30 ([ADR-081](../../2.Technical_Design_Document/2.f.Architectural_Decision_Documentation/ADR-081-training-programs-fitted-to-the-athlete.md), [US-4.7](../d.User_stories/US-4.7-training-programs.md), [US-4.8](../d.User_stories/US-4.8-start-a-fitted-plan.md), [US-4.9](../d.User_stories/US-4.9-rotation-and-repeating-programs.md)). Replaces Plan Activation. Screens and rules: [Program planner](../../7.Features/program-planner.md).

- **Program and Plan**: A program describes training without dates; a plan is one athlete's dated copy of it
- **Types**: Duration-based (weeks in phases), rotation (progress per completed session), repeating (daily or weekly) and custom (every session planned by the athlete)
- **Variants**: A program can have several variants, such as 12 weeks with 3 or 4 sessions per week, 14 weeks or 16 weeks
- **Creation**: Every user can create programs; a program is private until its owner makes it public
- **Personalisation**: The system suggests a variant and a starting load from the user's training history, and asks for the current level when there is not enough history
- **Wizard**: Programs are created in steps with Previous and Next: Basics, Weeks, Weekly Load and Review; each step is saved as a private draft
- **Weeks and Days**: Every week has its own tab with days; a day can hold several sessions, and weeks can have different numbers of sessions
- **Optional Phases**: Checkboxes add a build-up phase and a taper phase; all other weeks are main training
- **Weekly Load**: The load rises by 10% per week by default, by one fixed percentage or by a percentage per week; the total is always shown, and more than 25% in one week gives a warning
- **Training Days**: Users choose the weekdays they train on, and sessions are placed on those days
- **Preview**: Users see all sessions, changed weeks and overlaps before a plan starts; nothing is saved until they confirm

### Fitting a Duration-Based Program

- **End Date**: The plan ends on the chosen end date
- **More Time**: Weeks from the middle are repeated with the same load, evenly spread
- **Too Long**: The user is told that the plan will be shortened and must agree; weeks are then removed, evenly spread
- **More Than Double**: If the program needs more than double the available time, weeks are cut from the end of the training before the taper
- **Without a Taper**: A program that is far too long is cut from its end
- **Always Kept**: The first week, the taper if there is one, and at least one week of each phase; if they don't fit, the program can't be started
- **Load After Shortening**: The weekly load changes apply to the weeks that remain; repeated weeks don't grow

### Scheduling

- **Drag-and-Drop**: Drag-and-drop scheduling in calendar view
- **Conflict Detection**: Client and server-side detection of overlapping sessions
- **Calendar Views**: Support month/week/day views with proper time slots
- **Mobile Support**: Touch gesture support for mobile devices (screen width ≥320px)

Added 2026-12-30 ([ADR-084](../../2.Technical_Design_Document/2.f.Architectural_Decision_Documentation/ADR-084-library-nods-calendar-and-live-workout.md), [US-4.11](../d.User_stories/US-4.11-plan-and-find-training-in-the-calendar.md)), not built yet. Screens and rules: [Calendar](../../7.Features/calendar.md).

- **Time and Length**: Planning asks for both; a length has no upper limit
- **No Overlaps When Planning**: Creating a session on a taken time is refused; today only moving, copying and planning from the Library check this
- **Planned Days**: Marked in the month view
- **Filter**: By body part, type of workout or exercise
- **Reschedule**: A visible button next to dragging
- **Start Now**: Starting a workout never uses another day

### Exercise, Workout, Session and Program

Added 2026-12-30 ([ADR-082](../../2.Technical_Design_Document/2.f.Architectural_Decision_Documentation/ADR-082-four-training-levels-with-versions.md), [US-4.10](../d.User_stories/US-4.10-four-training-levels.md)). Replaces Reusable Workouts below once built.

- **Four Levels**: A workout holds exercises with sets, targets and breaks; a session holds workouts and the breaks between them; a program holds sessions on the days of each week
- **Library**: Exercises, workouts and programs are saved and can be used many times; sessions belong to a program or the calendar and aren't in the Library
- **Versions**: Changing a workout affects only new uses; owners can move a program to the new version
- **Targets**: Planned power and heart rate, next to repetitions, weight, distance, time, effort and rest

### Reusable Workouts

Added 2026-12-04 ([ADR-052](../../2.Technical_Design_Document/2.f.Architectural_Decision_Documentation/ADR-052-reusable-workouts.md), [US-4.6](../d.User_stories/US-4.6-reusable-workouts.md)).

- **Save as Workout**: Users can save one of their sessions as a named, reusable workout; it points to the session's planned structure and holds no exercises of its own
- **Private by Default**: A workout is private until its owner makes it public; a public workout shows only its planned structure, never what was actually done
- **Library**: The Library lists the user's own workouts and public ones, with Plan (at a chosen time) and Start (now)
- **No Double Booking**: Planning a workout into a time that overlaps another session is refused
- **Archive**: Owners can remove a workout from the Library; deleting the source session archives it

### Validation

- **Duration Validation**: Program duration 1-52 weeks
- **Overlap Prevention**: Prevent scheduling overlapping sessions
- **Timezone Handling**: Proper timezone handling for scheduled sessions

## Related Epics

- [E4: Planner Completion](../b.Epics/E4-planner-completion.md)

## Dependencies

### Technical Dependencies

- Calendar UI component
- Drag-and-drop library
- ETag support for concurrency

### Feature Dependencies

- [FR-001: User Registration](./FR-001-user-registration.md) - User accounts
- [FR-002: Login & Session](./FR-002-login-and-session.md) - Authentication
- [FR-003: Auth-Wall](./FR-003-authwall.md) - Protected routes

## Constraints

### Technical Constraints

- Plan persistence ≤500ms
- Calendar re-render ≤150ms
- Mobile touch gesture support
- No scroll-jank with long tasks >50ms

### Business Constraints

- Overlapping sessions must be prevented
- Last-writer-wins for concurrent edits
- Historical sessions preserved when plans are archived
- Editing a program never changes plans already started from it

## Assumptions

- Users understand calendar interface
- Time zones are handled correctly
- Mobile devices support touch gestures

## Risks & Issues

- **Risk**: Entering a program with many different weeks may be slow on a phone
- **Risk**: A starting load based on incomplete history may be too high or too low
- **Risk**: Performance degradation with many scheduled sessions
- **Risk**: Concurrency conflicts may frustrate users
- **Risk**: Mobile drag-and-drop may be difficult on small screens

## Open Questions

- A coach should review the 10% default, the 25% warning, the recovery week and the taper reduction before release

## Related Requirements

- [FR-005: Logging & Import](./FR-005-logging-and-import.md) - Session logging
- [FR-010: Exercise Library](./FR-010-exercise-library.md) - Exercise selection
- [NFR-003: Performance](./NFR-003-performance.md) - Performance requirements

---

**Last Updated**: 2026-12-30  
**Next Review**: 2025-02-21
