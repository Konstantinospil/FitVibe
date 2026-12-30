# US-4.7-AC01: Create a program

---

**AC ID**: US-4.7-AC01  
**Story ID**: [US-4.7](../d.User_stories/US-4.7-training-programs.md)  
**Status**: Proposed  
**Priority**: Medium  
**Test Method**: Integration + component  
**Created**: 2026-12-30  
**Updated**: 2026-12-30

---

## Criterion

Given an athlete with saved workouts, when they create a duration-based program with at least one variant, then it is stored with its phases (build-up, strengthening, tapering), weeks and sessions, each session pointing to a workout with a load factor. A variant has 1 to 52 weeks, 1 to 7 sessions per week and a taper as its last phase; other values are refused (`422`).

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
