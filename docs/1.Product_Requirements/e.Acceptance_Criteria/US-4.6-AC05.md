# US-4.6-AC05: Global workouts

---

**AC ID**: US-4.6-AC05  
**Story ID**: [US-4.6](../d.User_stories/US-4.6-reusable-workouts.md)  
**Status**: Approved  
**Priority**: Medium  
**Test Method**: Unit + integration + component  
**Created**: 2027-01-01  
**Updated**: 2027-01-01

---

## Criterion

The Library's Workouts tab has a list of global workouts, which belong to nobody and which every athlete can use. It holds 50 workouts and is sorted by name. Each one shows what it is about and its planned structure, and can be planned or started. The session is the athlete's own and private, with the description as its note. Nobody can rename, share or remove a global workout. An update of FitVibe that changes the list changes it for everyone, but never a planned or finished session.

## Test Method

Unit + integration + component.

## Evidence Required

- `tests/backend/db/fixtures/global-workouts.test.ts`
- `tests/backend/integration/global-workouts.integration.test.ts`
- `tests/frontend/components/LibraryWorkouts.test.tsx`

## Related Artifacts

- **Story**: [US-4.6](../d.User_stories/US-4.6-reusable-workouts.md)
- **Epic**: [E4](../b.Epics/E4-planner-completion.md)
- **Requirement**: [FR-004](../a.Requirements/FR-004-planner.md)
- **ADR**: [ADR-052](../../2.Technical_Design_Document/2.f.Architectural_Decision_Documentation/ADR-052-reusable-workouts.md)

---

**Last Updated**: 2027-01-01
