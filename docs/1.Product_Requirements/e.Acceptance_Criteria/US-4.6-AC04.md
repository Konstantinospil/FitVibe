# US-4.6-AC04: Manage and Archive Workouts

---

**AC ID**: US-4.6-AC04  
**Story ID**: [US-4.6](../d.User_stories/US-4.6-reusable-workouts.md)  
**Status**: Approved  
**Priority**: Medium  
**Test Method**: Integration + component  
**Created**: 2026-12-04  
**Updated**: 2026-12-04

---

## Criterion

The owner can rename a workout and switch it between private and public (`PATCH /api/v1/workouts/:id`), and remove it from the Library (`DELETE`, which archives it and leaves the session untouched); anyone else gets `404`. Deleting the source session (discarding its live workout) archives the workout in the same transaction, and the discard confirmation says the workout will leave the Library. After archiving, the session can be saved as a workout again. The athlete's workouts are part of their data export and are removed with their account.

**SMART Criteria Checklist**:

- **Specific**: Each owner action and what deletion does
- **Measurable**: Status codes and archived rows are asserted
- **Achievable**: Soft archive on the new table
- **Relevant**: Keeps the Library accurate and the athlete in control
- **Time-bound**: N/A

## Test Method

Integration + component.

## Evidence Required

- `tests/backend/integration/workouts.integration.test.ts` (rename, visibility, archive, source deletion archives, save again, export)
- `tests/frontend/components/LibraryWorkouts.test.tsx`, `tests/frontend/pages/LiveWorkout.test.tsx`

## Related Artifacts

- **Story**: [US-4.6](../d.User_stories/US-4.6-reusable-workouts.md)
- **Epic**: [E4](../b.Epics/E4-planner-completion.md)
- **Requirement**: [FR-004](../a.Requirements/FR-004-planner.md)
- **ADR**: [ADR-052](../../2.Technical_Design_Document/2.f.Architectural_Decision_Documentation/ADR-052-reusable-workouts.md)

---

**Last Updated**: 2026-12-04  
**Verified By**: {Name/Team}  
**Verified Date**: {YYYY-MM-DD}
