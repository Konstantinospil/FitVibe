# US-2.11-AC05: No calories on an exercise

---

**AC ID**: US-2.11-AC05  
**Story ID**: [US-2.11](../d.User_stories/US-2.11-what-an-exercise-is.md)  
**Status**: Approved  
**Priority**: Medium  
**Test Method**: Integration  
**Created**: 2026-12-30  
**Updated**: 2026-12-31

---

## Criterion

No page or form shows MET. No exercise, workout, program or planned session shows or takes calories. They are accepted only together with a finished workout; otherwise the server refuses them (`400`).

## Test Method

Integration.

## Evidence Required

- `tests/backend/integration/global-workouts.integration.test.ts`

## Related Artifacts

- **Story**: [US-2.11](../d.User_stories/US-2.11-what-an-exercise-is.md)
- **Epic**: [E2](../b.Epics/E2-exercise-library.md)
- **Requirement**: [FR-010](../a.Requirements/FR-010-exercise-library.md)
- **ADR**: [ADR-085](../../2.Technical_Design_Document/2.f.Architectural_Decision_Documentation/ADR-085-what-an-exercise-is.md)

---

**Last Updated**: 2026-12-31
