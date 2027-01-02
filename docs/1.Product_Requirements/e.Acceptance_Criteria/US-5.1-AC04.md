# US-5.1-AC04: Calories of a finished workout

---

**AC ID**: US-5.1-AC04  
**Story ID**: [US-5.1](../d.User_stories/US-5.1-manual-logging.md)  
**Status**: Approved  
**Priority**: Medium  
**Test Method**: Integration + component  
**Created**: 2027-01-01  
**Updated**: 2027-01-01

---

## Criterion

An athlete can enter the calories they burned, in whole kilocalories from 1 to 20,000, when finishing a live workout, in the manual Log and later on the session page, where they can also correct or remove them. The field is optional. Only the athlete sees the number, also when the session is public. A planned or running session has no calories, and the server refuses them (`400`).

## Test Method

Integration + component.

## Evidence Required

- `tests/backend/integration/global-workouts.integration.test.ts`
- `tests/frontend/pages/SessionDetail.test.tsx`
- `tests/frontend/pages/Log.test.tsx`
- `tests/frontend/pages/LiveWorkout.test.tsx`

## Related Artifacts

- **Story**: [US-5.1](../d.User_stories/US-5.1-manual-logging.md)
- **Epic**: [E5](../b.Epics/E5-logging-and-import.md)
- **Requirement**: [FR-005](../a.Requirements/FR-005-logging-and-import.md)
- **PRD Reference**: PRD §Logging & Import
- **TDD Reference**: TDD §Logging & Import
- **ADR**: [ADR-086](../../2.Technical_Design_Document/2.f.Architectural_Decision_Documentation/ADR-086-global-workouts-and-calories.md)

---

**Last Updated**: 2027-01-01
