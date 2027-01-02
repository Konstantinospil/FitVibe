# FR-010 — Exercise Library

---

**Requirement ID**: FR-010  
**Type**: Functional Requirement  
**Title**: Exercise Library  
**Status**: Progressing  
**Priority**: Medium  
**Gate**: SILVER  
**Owner**: ENG/QA  
**Created**: 2025-01-20  
**Updated**: 2026-12-30

> **Status corrected 2026-12-28: Done → Progressing.** US-2.1, US-2.2, US-2.5 and US-2.6 stay open until #382 is finished.

> **Changed 2026-12-30 ([ADR-084](../../2.Technical_Design_Document/2.f.Architectural_Decision_Documentation/ADR-084-library-nods-calendar-and-live-workout.md)):** exercises become always public and reportable, the Library shows exercises, workouts and programs, and the editors fit the exercise (US-2.8 to US-2.11). Until they are built, the app behaves as described under "Today" below. Screens and rules: [Library](../../7.Features/library.md), [Exercises](../../7.Features/exercises.md).

---

## Executive Summary

This functional requirement specifies exercise library management capabilities that the system must provide.

Enable users and administrators to create, manage, and discover exercises with proper categorization, moderation, and historical preservation.

## Business Context

- **Business Objective**: Provide a comprehensive exercise library that supports both personal and global exercise definitions with proper categorization and discovery.
- **Success Criteria**: Users can create exercises for everyone, find them easily, and exercises are properly archived (not deleted) to maintain historical accuracy.
- **Target Users**: All authenticated users (personal exercises), Administrators (global exercises)

## Traceability

- **PRD Reference**: PRD §4.3 (FR-3 Exercise Library)
- **TDD Reference**: TDD §Exercise Module

## Functional Requirements

### Exercise Management

#### Create Exercises

Users and administrators can create exercises with the following attributes:

- **Name**: Exercise name (required, text)
- **Type**: Distance/duration, duration, repetition or result; it fixes what can be set and the units ([ADR-085](../../2.Technical_Design_Document/2.f.Architectural_Decision_Documentation/ADR-085-what-an-exercise-is.md), [US-2.11](../d.User_stories/US-2.11-what-an-exercise-is.md)). Today: one of 24 types, such as Strength, Endurance or HIIT
- **Vibes**: A main Vibe, and optionally a second one
- **Body Parts**: Optionally a main and an auxiliary one. Today: one muscle group
- **Equipment**: One or more fixed values, used as a filter
- **Description**: Optional exercise description, in the language it was written in; athletes' texts are never translated
- **Visibility**: Always public (US-2.8). Today: private by default, or public
- **Instructions and Photos**: Planned with [US-2.7](../d.User_stories/US-2.7-exercise-photos-and-instructions.md); videos follow after their own decision ([ADR-082](../../2.Technical_Design_Document/2.f.Architectural_Decision_Documentation/ADR-082-four-training-levels-with-versions.md), [Program planner](../../7.Features/program-planner.md))

#### Edit Exercises

- Users can edit their own personal exercises
- Administrators can edit global exercises, and hide reported ones (US-2.8)
- Edits preserve historical accuracy (see archival below)

#### Archive Exercises

- **Safe Delete = Archive**: Exercises are archived, not deleted
- **Hidden from Selectors**: Archived exercises do not appear in exercise selectors
- **Retained for History**: Archived exercises remain accessible in historical sessions

### Exercise Visibility

- **Always Public**: Every exercise can be found and used by all signed-in users ([US-2.8](../d.User_stories/US-2.8-public-exercises-and-reports.md)). Today, new exercises are private until their owner makes them public
- **Global Exercises**: Administrators create exercises for everyone
- **Hidden Owners**: Exercises of suspended accounts, and between users with a block, are hidden; finished sessions keep their names
- **Reports**: Users can report public exercises, workouts and programs; administrators resolve the reports in the Backoffice

### Library

- **Three Lists**: Exercises, workouts and programs, side by side or as tabs on a phone, each with a plus icon ([US-2.9](../d.User_stories/US-2.9-one-library.md))
- **Plan**: Every element can be planned; a program asks for the start and end date, the others for the day
- **Nodded First**: Nodded elements stand at the top ([US-3.12](../d.User_stories/US-3.12-one-nod-that-also-bookmarks.md))
- **Sorting**: By best match when searching, otherwise by name
- **Editors That Fit**: An editor asks only for values that fit the exercise ([US-2.10](../d.User_stories/US-2.10-editors-that-fit-the-exercise.md))

### Exercise Reuse

#### Session Integration

- **Snapshot on Use**: When an exercise is used in a session, a snapshot of the exercise name is retained in `session_exercises`
- **Historical Accuracy**: Exercise changes do not affect historical session records
- **Version Preservation**: Historical sessions reflect the exercise name at the time of session creation

## Related Epics

- [E2: Exercise Library](../b.Epics/E2-exercise-library.md)

## Dependencies

### Technical Dependencies

- Database for exercise storage
- Search functionality
- Access control system

### Feature Dependencies

- [FR-001: User Registration](./FR-001-user-registration.md) - User accounts
- [FR-002: Login & Session](./FR-002-login-and-session.md) - Authentication
- [FR-004: Planner](./FR-004-planner.md) - Exercise selection in planner
- [FR-005: Logging & Import](./FR-005-logging-and-import.md) - Exercise selection in logger
- [FR-008: Admin & RBAC](./FR-008-admin-and-rbac.md) - Admin global exercise management

## Constraints

### Technical Constraints

- Exercise creation ≤500ms
- Search response time ≤400ms
- Name uniqueness per owner enforced

### Business Constraints

- Exercises must be archived, not deleted
- Historical accuracy must be preserved
- Global exercises accessible to all users

## Assumptions

- Users understand exercise categorization
- Administrators will curate global exercises
- Exercise names are meaningful and searchable

## Risks & Issues

- **Risk**: Large exercise libraries may impact search performance
- **Risk**: Duplicate exercise names may confuse users
- **Risk**: Exercise archival may complicate data management

## Open Questions

- What is the maximum number of exercises per user?

## Related Requirements

- [FR-004: Planner](./FR-004-planner.md) - Exercise selection
- [FR-005: Logging & Import](./FR-005-logging-and-import.md) - Exercise selection
- [FR-008: Admin & RBAC](./FR-008-admin-and-rbac.md) - Global exercise management

---

**Last Updated**: 2026-12-30  
**Next Review**: 2025-02-21
