# US-4.9-AC01: Rotation programs

---

**AC ID**: US-4.9-AC01  
**Story ID**: [US-4.9](../d.User_stories/US-4.9-rotation-and-repeating-programs.md)  
**Status**: Proposed  
**Priority**: Medium  
**Test Method**: Integration + component  
**Created**: 2026-12-30  
**Updated**: 2026-12-30

---

## Criterion

Given a rotation program with sessions A and B, when an athlete completes a session, then the next one in the rotation follows on the next training day, and that session's load rises by its step the next time it comes. A missed session moves to the next training day and the load doesn't rise.

## Test Method

Integration + component.

## Evidence Required

Named when the tests are written.

## Related Artifacts

- **Story**: [US-4.9](../d.User_stories/US-4.9-rotation-and-repeating-programs.md)
- **Epic**: [E4](../b.Epics/E4-planner-completion.md)
- **Requirement**: [FR-004](../a.Requirements/FR-004-planner.md)
- **ADR**: [ADR-081](../../2.Technical_Design_Document/2.f.Architectural_Decision_Documentation/ADR-081-training-programs-fitted-to-the-athlete.md)

---

**Last Updated**: 2026-12-30
