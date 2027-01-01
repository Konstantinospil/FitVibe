# US-4.7-AC01: Create a program

---

**AC ID**: US-4.7-AC01  
**Story ID**: [US-4.7](../d.User_stories/US-4.7-training-programs.md)  
**Status**: Approved  
**Priority**: Medium  
**Test Method**: Integration + component  
**Created**: 2026-12-30  
**Updated**: 2026-12-30

---

## Criterion

When an athlete completes the wizard, the program is stored with its length of 1 to 52 weeks, its phases and its sessions on the days of each week. A day can hold several sessions, and weeks can have different numbers of sessions. Build-up and taper are optional, chosen with checkboxes, and have a number of weeks; all other weeks are main training. Other values are refused (`422`).

## Test Method

Integration + component.

## Evidence Required

Named when the tests are written.

## Related Artifacts

- **Story**: [US-4.7](../d.User_stories/US-4.7-training-programs.md)
- **Epic**: [E4](../b.Epics/E4-planner-completion.md)
- **Requirement**: [FR-004](../a.Requirements/FR-004-planner.md)
- **ADR**: [ADR-082](../../2.Technical_Design_Document/2.f.Architectural_Decision_Documentation/ADR-082-four-training-levels-with-versions.md)

---

**Last Updated**: 2026-12-30
