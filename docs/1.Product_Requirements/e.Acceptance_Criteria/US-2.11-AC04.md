# US-2.11-AC04: The new global exercises

---

**AC ID**: US-2.11-AC04  
**Story ID**: [US-2.11](../d.User_stories/US-2.11-what-an-exercise-is.md)  
**Status**: Approved  
**Priority**: Medium  
**Test Method**: Migration + unit  
**Created**: 2026-12-30  
**Updated**: 2026-12-31

---

## Criterion

After the Library purge (US-2.8-AC05), the reviewed list of global exercises is seeded. Every former global exercise is kept, renamed, merged, turned into a public workout or removed, as the list says. Names are unique.

## Test Method

Migration + unit.

## Evidence Required

- `tests/backend/db/seeds/seed-files.test.ts`
- `tests/backend/seeds/seeds.test.ts`
- `tests/backend/db/fixtures/global-workouts.test.ts`
- Open: of the 20 former exercises that are workouts, 11 are offered as global workouts (US-4.6-AC05)

## Related Artifacts

- **Story**: [US-2.11](../d.User_stories/US-2.11-what-an-exercise-is.md)
- **Epic**: [E2](../b.Epics/E2-exercise-library.md)
- **Requirement**: [FR-010](../a.Requirements/FR-010-exercise-library.md)
- **ADR**: [ADR-085](../../2.Technical_Design_Document/2.f.Architectural_Decision_Documentation/ADR-085-what-an-exercise-is.md)

---

**Last Updated**: 2026-12-31
