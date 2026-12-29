# US-4.6-AC04: Manage and Archive Workouts

---

**AC ID**: US-4.6-AC04  
**Story ID**: [US-4.6](../d.User_stories/US-4.6-reusable-workouts.md)  
**Status**: Verified  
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

- `tests/backend/integration/workouts.integration.test.ts`: "lets only the owner rename, share and remove a workout"; "archives the workout when its source session is deleted or canceled"; "includes the athlete's workouts in the data export"
- `tests/frontend/pages/LiveWorkout.test.tsx`: "warns that discarding also removes the Library workout saved from it (ADR-052)"

## Verification

Verified on 2026-12-28 against [CI run 52328258659](https://github.com/Konstantinospil/FitVibe/actions/runs/52328258659) (pull request #809 at `d22f8cbd`, all jobs green), with the tests named above.

## Related Artifacts

- **Story**: [US-4.6](../d.User_stories/US-4.6-reusable-workouts.md)
- **Epic**: [E4](../b.Epics/E4-planner-completion.md)
- **Requirement**: [FR-004](../a.Requirements/FR-004-planner.md)
- **ADR**: [ADR-052](../../2.Technical_Design_Document/2.f.Architectural_Decision_Documentation/ADR-052-reusable-workouts.md)

---

**Last Updated**: 2026-12-28
