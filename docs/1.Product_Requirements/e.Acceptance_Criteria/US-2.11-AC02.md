# US-2.11-AC02: Vibes and body parts

---

**AC ID**: US-2.11-AC02  
**Story ID**: [US-2.11](../d.User_stories/US-2.11-what-an-exercise-is.md)  
**Status**: Approved  
**Priority**: Medium  
**Test Method**: Integration + component  
**Created**: 2026-12-30  
**Updated**: 2026-12-31

---

## Criterion

A main Vibe is required. A second Vibe, a main body part and an auxiliary body part are optional, and a second value must differ from the main one. The second Vibe counts half as much as the main one. Points, Vibes, the Calendar's cardio marks and its filter read these fields.

## Test Method

Integration + component.

## Evidence Required

- `tests/backend/integration/global-exercises.integration.test.ts`
- `tests/backend/modules/points/vibe-level.service.test.ts`
- `tests/backend/modules/sessions/sessions.marks.service.test.ts`
- `tests/frontend/components/ExerciseCreator.test.tsx`

## Related Artifacts

- **Story**: [US-2.11](../d.User_stories/US-2.11-what-an-exercise-is.md)
- **Epic**: [E2](../b.Epics/E2-exercise-library.md)
- **Requirement**: [FR-010](../a.Requirements/FR-010-exercise-library.md)
- **ADR**: [ADR-085](../../2.Technical_Design_Document/2.f.Architectural_Decision_Documentation/ADR-085-what-an-exercise-is.md)

---

**Last Updated**: 2026-12-31
