# US-2.7: Exercise Photos and Instructions

---

**Story ID**: US-2.7  
**Epic ID**: [E2](../b.Epics/E2-exercise-library.md)  
**Title**: Exercise Photos and Instructions  
**Status**: Open  
**Story Points**: 5  
**Priority**: Medium  
**Created**: 2026-12-30  
**Updated**: 2026-12-30

---

## User Story

**As an** athlete  
**I want** to add instructions and photos to an exercise  
**So that** I and others can see how it is done

## Description

Exercises get instructions and photos. Videos follow later: they need their own decision on limits, conversion, storage and captions. Decision: [ADR-082](../../2.Technical_Design_Document/2.f.Architectural_Decision_Documentation/ADR-082-four-training-levels-with-versions.md). Feature: [Program planner](../../7.Features/program-planner.md). Issue: [#821](https://github.com/Konstantinospil/FitVibe/issues/821).

## Related Acceptance Criteria

- [US-2.7-AC01](../e.Acceptance_Criteria/US-2.7-AC01.md): Add instructions and photos
- [US-2.7-AC02](../e.Acceptance_Criteria/US-2.7-AC02.md): Photos are checked and personal

## Dependencies

### Story Dependencies

- [US-2.1: Exercise CRUD](../d.User_stories/US-2.1-exercise-crud.md): creating and changing exercises

## Technical Notes

- Reuse the image upload of session photos and avatars
- Table `exercise_media` (ADR-082 §6)

## Definition of Done

- [ ] All acceptance criteria met
- [ ] Code implemented and reviewed
- [ ] Tests written and passing (≥80% coverage)
- [ ] Documentation updated
- [ ] Evidence collected for all ACs

---

**Last Updated**: 2026-12-30
