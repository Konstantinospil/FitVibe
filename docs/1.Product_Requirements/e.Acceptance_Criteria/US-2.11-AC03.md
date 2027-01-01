# US-2.11-AC03: Find by filter

---

**AC ID**: US-2.11-AC03  
**Story ID**: [US-2.11](../d.User_stories/US-2.11-what-an-exercise-is.md)  
**Status**: Approved  
**Priority**: Medium  
**Test Method**: Integration + component  
**Created**: 2026-12-30  
**Updated**: 2026-12-31

---

## Criterion

Exercises can be filtered by type, Vibe, body part and equipment, and the filters can be combined. Vibe and body part match the main and the second value; exercises with the main value come first. Equipment is a list of fixed values, named in all five languages. A body part can also be chosen on a drawing of the body, front and back, by touch or mouse. A list next to the drawing offers the same areas for keyboard and screen reader.

## Test Method

Integration + component.

## Evidence Required

- `tests/backend/integration/exercise-search.integration.test.ts`
- `tests/frontend/pages/Library.test.tsx`
- `tests/frontend/components/BodyMapDialog.test.tsx`

## Related Artifacts

- **Story**: [US-2.11](../d.User_stories/US-2.11-what-an-exercise-is.md)
- **Epic**: [E2](../b.Epics/E2-exercise-library.md)
- **Requirement**: [FR-010](../a.Requirements/FR-010-exercise-library.md)
- **ADR**: [ADR-085](../../2.Technical_Design_Document/2.f.Architectural_Decision_Documentation/ADR-085-what-an-exercise-is.md)

---

**Last Updated**: 2026-12-31
