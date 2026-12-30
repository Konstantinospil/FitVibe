# Epic 2: Exercise Library

---

**Epic ID**: E2  
**Requirement ID**: [FR-010](../a.Requirements/FR-010-exercise-library.md)  
**Title**: Exercise Library  
**Status**: Progressing  
**Priority**: Medium  
**Gate**: SILVER  
**Estimated Total Effort**: 10-15 story points  
**Created**: 2025-01-20  
**Updated**: 2026-12-30

> **Status corrected 2026-12-28: Done → Progressing.** US-2.1, US-2.2, US-2.5 and US-2.6 stay open until #382 is finished.

---

## Description

Provide a comprehensive exercise library that supports both personal and global exercise definitions with proper categorization, visibility controls, discovery capabilities, and historical preservation.

## Business Value

Enables users to create, manage, and discover exercises, providing a foundation for workout planning and logging. Global exercises curated by administrators ensure consistency and quality across the platform.

## Related Activities

- [E2-A1: Exercise CRUD Operations](../c.Activities/E2-A1-exercise-crud-operations.md)
- [E2-A2: Exercise Search & Discovery](../c.Activities/E2-A2-exercise-search-and-discovery.md)
- [E2-A3: Exercise Snapshots & History](../c.Activities/E2-A3-exercise-snapshots-and-history.md)
- [E2-A4: Global Exercise Management](../c.Activities/E2-A4-global-exercise-management.md)
- [E2-A5: Exercise Selector Component](../c.Activities/E2-A5-exercise-selector-component.md)
- [E2-A6: Exercise Testing Suite](../c.Activities/E2-A6-exercise-testing-suite.md)

## Related User Stories

- [US-2.1: Exercise CRUD](../d.User_stories/US-2.1-exercise-crud.md)
- [US-2.2: Exercise Search](../d.User_stories/US-2.2-exercise-search.md)
- [US-2.3: Exercise Snapshots](../d.User_stories/US-2.3-exercise-snapshots.md)
- [US-2.4: Global Exercises](../d.User_stories/US-2.4-global-exercises.md)
- [US-2.5: Exercise Selector](../d.User_stories/US-2.5-exercise-selector.md)
- [US-2.6: Exercise Testing](../d.User_stories/US-2.6-exercise-testing.md)
- [US-2.7: Exercise Photos and Instructions](../d.User_stories/US-2.7-exercise-photos-and-instructions.md)
- [US-2.8: Public Exercises and Reports](../d.User_stories/US-2.8-public-exercises-and-reports.md)
- [US-2.9: One Library for Exercises, Workouts and Programs](../d.User_stories/US-2.9-one-library.md)
- [US-2.10: Editors That Fit the Exercise](../d.User_stories/US-2.10-editors-that-fit-the-exercise.md)
- [US-2.11: What an Exercise Is](../d.User_stories/US-2.11-what-an-exercise-is.md)

## Dependencies

### Epic Dependencies

- [FR-010: Exercise Library](../a.Requirements/FR-010-exercise-library.md): Parent requirement
- [FR-001: User Registration](../a.Requirements/FR-001-user-registration.md): User accounts
- [FR-002: Login & Session](../a.Requirements/FR-002-login-and-session.md): Authentication
- [FR-008: Admin & RBAC](../a.Requirements/FR-008-admin-and-rbac.md): Admin global exercise management

### Blocking Dependencies

- [FR-004: Planner](../a.Requirements/FR-004-planner.md): Exercise selection in planner
- [FR-005: Logging & Import](../a.Requirements/FR-005-logging-and-import.md): Exercise selection in logger

## Success Criteria

- Users can create and manage personal exercises
- Administrators can create global exercises
- Exercise search and discovery works effectively
- Exercises are properly archived (not deleted) to maintain historical accuracy
- Exercise snapshots preserve historical session data

## Risks & Mitigation

- **Risk**: Large exercise libraries may impact search performance
  - **Mitigation**: Implement efficient indexing and pagination
- **Risk**: Duplicate exercise names may confuse users
  - **Mitigation**: Name uniqueness per owner and clear naming guidelines
- **Risk**: Exercise archival may complicate data management
  - **Mitigation**: Clear archival strategy and documentation

---

**Last Updated**: 2026-12-30  
**Next Review**: N/A (Epic completed)
