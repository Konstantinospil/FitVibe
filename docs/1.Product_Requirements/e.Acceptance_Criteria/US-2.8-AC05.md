# US-2.8-AC05: Empty the Library

---

**AC ID**: US-2.8-AC05  
**Story ID**: [US-2.8](../d.User_stories/US-2.8-public-exercises-and-reports.md)  
**Status**: Approved  
**Priority**: Medium  
**Test Method**: Migration  
**Created**: 2026-12-30  
**Updated**: 2026-12-30

---

## Criterion

One migration removes all exercises, also the global ones, all saved workouts and all bookmarks, and the new global exercises are then seeded. Finished sessions stay, with the names of their exercises; their personal records are removed with the exercises, and they no longer match a filter by body part.

## Test Method

Migration.

## Evidence Required

- `tests/backend/integration/exercise-definition.integration.test.ts`

## Related Artifacts

- **Story**: [US-2.8](../d.User_stories/US-2.8-public-exercises-and-reports.md)
- **Epic**: [E2](../b.Epics/E2-exercise-library.md)
- **Requirement**: [FR-010](../a.Requirements/FR-010-exercise-library.md)
- **ADR**: [ADR-084](../../2.Technical_Design_Document/2.f.Architectural_Decision_Documentation/ADR-084-library-nods-calendar-and-live-workout.md)

---

**Last Updated**: 2026-12-30
