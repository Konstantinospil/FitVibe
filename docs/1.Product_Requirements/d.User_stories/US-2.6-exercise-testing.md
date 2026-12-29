# US-2.6: Exercise Testing

---

**Story ID**: US-2.6  
**Epic ID**: [E2](../b.Epics/E2-exercise-library.md)  
**Title**: Exercise Testing  
**Status**: Progressing  
**Story Points**: 3  
**Priority**: Medium  
**Created**: 2025-01-21  
**Updated**: 2026-12-28

> **Status corrected 2026-12-28: Done → Progressing.** #382 is still open: the browser test that ends in archiving is missing.

---

## User Story

**As a** developer  
**I want** comprehensive test coverage for exercise features  
**So that** I can ensure reliability and prevent regressions

## Description

The exercise library feature requires comprehensive testing at unit, integration, and E2E levels. Tests must cover CRUD operations, archival, visibility model, search, and access control.

## Related Acceptance Criteria

- [US-2.6-AC01](../e.Acceptance_Criteria/US-2.6-AC01.md): Unit test coverage
- [US-2.6-AC02](../e.Acceptance_Criteria/US-2.6-AC02.md): Integration tests
- [US-2.6-AC03](../e.Acceptance_Criteria/US-2.6-AC03.md): E2E tests

## Dependencies

### Story Dependencies

- [US-2.1: Exercise CRUD](../d.User_stories/US-2.1-exercise-crud.md): Feature to test
- [US-2.2: Exercise Search](../d.User_stories/US-2.2-exercise-search.md): Feature to test
- [US-2.3: Exercise Snapshots](../d.User_stories/US-2.3-exercise-snapshots.md): Feature to test
- [US-2.4: Global Exercises](../d.User_stories/US-2.4-global-exercises.md): Feature to test
- [US-2.5: Exercise Selector](../d.User_stories/US-2.5-exercise-selector.md): Feature to test

## Technical Notes

- Unit test coverage ≥90%
- Integration tests for API flows
- E2E tests for complete workflows

## Test Strategy

- Unit tests for business logic
- Integration tests for API endpoints
- E2E tests for user workflows

## Definition of Done

- [x] All acceptance criteria met
- [x] Code implemented and reviewed
- [x] Tests written and passing (≥80% coverage)
- [x] Documentation updated
- [x] Evidence collected for all ACs

---

**Last Updated**: 2026-12-28
**Next Review**: N/A (Story completed)
