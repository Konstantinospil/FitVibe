# Epic 4: Planner Completion

---

**Epic ID**: E4  
**Requirement ID**: [FR-004](../a.Requirements/FR-004-planner.md)  
**Title**: Planner Completion  
**Status**: Progressing  
**Priority**: Medium  
**Gate**: SILVER  
**Estimated Total Effort**: 12-18 story points  
**Created**: 2025-01-20  
**Updated**: 2026-12-30

> **Reopened 2026-12-30: Done → Progressing.** Training programs ([ADR-081](../../2.Technical_Design_Document/2.f.Architectural_Decision_Documentation/ADR-081-training-programs-fitted-to-the-athlete.md)) and the four training levels ([ADR-082](../../2.Technical_Design_Document/2.f.Architectural_Decision_Documentation/ADR-082-four-training-levels-with-versions.md)) add US-4.7 to US-4.10, and the Calendar changes (ADR-084) US-4.11. US-4.1 to US-4.6 stay as verified.

---

## Description

Enable users to plan training sessions with drag-and-drop scheduling, conflict detection, plan management (CRUD, activation, progress tracking), and mobile touch gesture support.

## Business Value

Allows users to plan their training effectively, improving adherence and goal achievement. The planner is a core feature that differentiates FitVibe from simple logging apps.

## Related Activities

- [E4-A1: Plan CRUD Operations](../c.Activities/E4-A1-plan-crud-operations.md)
- [E4-A2: Plan Activation & Progress Tracking](../c.Activities/E4-A2-plan-activation-and-progress-tracking.md)
- [E4-A3: Drag-and-Drop Scheduling](../c.Activities/E4-A3-drag-and-drop-scheduling.md)
- [E4-A4: Mobile Touch Gestures](../c.Activities/E4-A4-mobile-touch-gestures.md)
- [E4-A5: Planner Testing Suite](../c.Activities/E4-A5-planner-testing-suite.md)

## Related User Stories

- [US-4.1: Plan CRUD](../d.User_stories/US-4.1-plan-crud.md)
- [US-4.2: Plan Activation & Progress](../d.User_stories/US-4.2-plan-activation-progress.md)
- [US-4.3: Drag-and-Drop Scheduling](../d.User_stories/US-4.3-drag-and-drop-scheduling.md)
- [US-4.4: Mobile Touch Gestures](../d.User_stories/US-4.4-mobile-touch-gestures.md)
- [US-4.5: Planner Testing](../d.User_stories/US-4.5-planner-testing.md)
- [US-4.6: Reusable Workouts](../d.User_stories/US-4.6-reusable-workouts.md)
- [US-4.7: Training Programs](../d.User_stories/US-4.7-training-programs.md)
- [US-4.8: Start a Fitted Plan](../d.User_stories/US-4.8-start-a-fitted-plan.md)
- [US-4.9: Rotation and Repeating Programs](../d.User_stories/US-4.9-rotation-and-repeating-programs.md)
- [US-4.10: Exercise, Workout, Session and Program](../d.User_stories/US-4.10-four-training-levels.md)
- [US-4.11: Plan and Find Training in the Calendar](../d.User_stories/US-4.11-plan-and-find-training-in-the-calendar.md)

## Dependencies

### Epic Dependencies

- [FR-004: Planner](../a.Requirements/FR-004-planner.md): Parent requirement
- [FR-001: User Registration](../a.Requirements/FR-001-user-registration.md): User accounts
- [FR-002: Login & Session](../a.Requirements/FR-002-login-and-session.md): Authentication
- [FR-003: Auth-Wall](../a.Requirements/FR-003-authwall.md): Protected routes

### Blocking Dependencies

{Note: Blocking dependencies will be identified as activities are defined}

## Success Criteria

- Users can create, edit, and delete training plans
- Programs can be started, and are fitted to the athlete's level, dates and training days
- Drag-and-drop scheduling works smoothly (re-render ≤150ms)
- Conflict detection works client and server-side
- Mobile touch gestures work correctly
- Plan progress tracking is accurate

## Risks & Mitigation

- **Risk**: Performance degradation with many scheduled sessions
  - **Mitigation**: Efficient calendar rendering and pagination
- **Risk**: Concurrency conflicts may frustrate users
  - **Mitigation**: ETag support and clear conflict resolution
- **Risk**: Mobile drag-and-drop may be difficult on small screens
  - **Mitigation**: Touch-optimized UI and gesture support

---

**Last Updated**: 2026-12-30  
**Next Review**: 2025-02-21
