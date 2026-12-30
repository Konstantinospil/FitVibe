# US-2.8: Public Exercises and Reports

---

**Story ID**: US-2.8  
**Epic ID**: [E2](../b.Epics/E2-exercise-library.md)  
**Title**: Public Exercises and Reports  
**Status**: Open  
**Story Points**: 8  
**Priority**: Medium  
**Created**: 2026-12-30  
**Updated**: 2026-12-30

---

## User Story

**As an** athlete  
**I want** to add exercises that everyone can use, and to report unsuitable ones  
**So that** the exercise library grows and stays decent

## Description

Exercises are always public; workouts and programs can be private or public. Athletes report unsuitable public content, and administrators resolve the reports in the Backoffice. The Library is emptied once, together with the new exercise definition, because FitVibe is in alpha and has no users. Decision: [ADR-084](../../2.Technical_Design_Document/2.f.Architectural_Decision_Documentation/ADR-084-library-nods-calendar-and-live-workout.md). Screens and rules: [Library](../../7.Features/library.md).

## Related Acceptance Criteria

- [US-2.8-AC01](../e.Acceptance_Criteria/US-2.8-AC01.md): Exercises are always public
- [US-2.8-AC02](../e.Acceptance_Criteria/US-2.8-AC02.md): Hidden owners
- [US-2.8-AC03](../e.Acceptance_Criteria/US-2.8-AC03.md): Report public content
- [US-2.8-AC04](../e.Acceptance_Criteria/US-2.8-AC04.md): Resolve reports in the Backoffice
- [US-2.8-AC05](../e.Acceptance_Criteria/US-2.8-AC05.md): Empty the Library
- [US-2.8-AC06](../e.Acceptance_Criteria/US-2.8-AC06.md): No translation of athletes' texts

## Dependencies

### Story Dependencies

- [US-3.7: Content Reporting](../d.User_stories/US-3.7-content-reporting.md): the report queue to extend
- [US-2.4: Global Exercises](../d.User_stories/US-2.4-global-exercises.md): global exercises

## Technical Notes

- The new exercise definition is decided first; it sets the fields and the new global exercises
- `is_public` and `description_de` are removed
- Adding a photo to an exercise stays closed to restricted accounts (US-2.7-AC02)

## Definition of Done

- [ ] All acceptance criteria met
- [ ] Code implemented and reviewed
- [ ] Tests written and passing (≥80% coverage)
- [ ] Documentation updated
- [ ] Evidence collected for all ACs

---

**Last Updated**: 2026-12-30
