# US-4.7-AC03: Edit and archive

---

**AC ID**: US-4.7-AC03  
**Story ID**: [US-4.7](../d.User_stories/US-4.7-training-programs.md)  
**Status**: Proposed  
**Priority**: Medium  
**Test Method**: Integration + component  
**Created**: 2026-12-30  
**Updated**: 2026-12-30

---

## Criterion

The owner can edit and archive a program; others can't (`404`). Editing or archiving it doesn't change plans already started from it. A workout used by an active program can't be archived, and its source session can't be deleted (`409 E.WORKOUT.IN_USE`).

## Test Method

Integration + component.

## Evidence Required

Named when the tests are written.

## Related Artifacts

- **Story**: [US-4.7](../d.User_stories/US-4.7-training-programs.md)
- **Epic**: [E4](../b.Epics/E4-planner-completion.md)
- **Requirement**: [FR-004](../a.Requirements/FR-004-planner.md)
- **ADR**: [ADR-081](../../2.Technical_Design_Document/2.f.Architectural_Decision_Documentation/ADR-081-training-programs-fitted-to-the-athlete.md)

---

**Last Updated**: 2026-12-30
