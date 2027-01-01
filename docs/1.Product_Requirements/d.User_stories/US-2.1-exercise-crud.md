# US-2.1: Exercise CRUD

---

**Story ID**: US-2.1  
**Epic ID**: [E2](../b.Epics/E2-exercise-library.md)  
**Title**: Exercise CRUD  
**Status**: Progressing  
**Story Points**: 5  
**Priority**: Medium  
**Created**: 2025-01-21  
**Updated**: 2026-12-30

> **Status corrected 2026-12-28: Done → Progressing.** #382 is still open: US-2.1-AC02 names another method than the API.

---

> **To change (2026-12-30):** exercises become always public ([ADR-084](../../2.Technical_Design_Document/2.f.Architectural_Decision_Documentation/ADR-084-library-nods-calendar-and-live-workout.md)). When [US-2.8](./US-2.8-public-exercises-and-reports.md) is built, US-2.1-AC04 becomes Superseded.

## User Story

**As a** authenticated user  
**I want** to create, update, and archive my personal exercises  
**So that** I can build and manage my exercise library

## Description

Users need the ability to perform CRUD operations on exercises with proper validation, visibility controls, and archival (soft-delete) to maintain historical accuracy.

## Related Acceptance Criteria

- [US-2.1-AC01](../e.Acceptance_Criteria/US-2.1-AC01.md): Exercise creation
- [US-2.1-AC02](../e.Acceptance_Criteria/US-2.1-AC02.md): Exercise updates
- [US-2.1-AC03](../e.Acceptance_Criteria/US-2.1-AC03.md): Exercise archival
- [US-2.1-AC04](../e.Acceptance_Criteria/US-2.1-AC04.md): Exercise visibility model
- [US-2.1-AC05](../e.Acceptance_Criteria/US-2.1-AC05.md): Name uniqueness

## Dependencies

### Feature Dependencies

- [FR-001: User Registration](../a.Requirements/FR-001-user-registration.md): User accounts required
- [FR-002: Login & Session](../a.Requirements/FR-002-login-and-session.md): Authentication required

## Technical Notes

- Exercises saved within ≤500ms
- Soft-delete via archived_at timestamp
- Visibility: private (default) or public
- Name uniqueness per owner

## Test Strategy

- Integration tests for API endpoints
- E2E tests for complete workflow
- Unit tests for validation logic

## Definition of Done

- [x] All acceptance criteria met
- [x] Code implemented and reviewed
- [x] Tests written and passing (≥80% coverage)
- [x] Documentation updated
- [x] Evidence collected for all ACs

---

**Last Updated**: 2026-12-30
**Next Review**: N/A (Story completed)
