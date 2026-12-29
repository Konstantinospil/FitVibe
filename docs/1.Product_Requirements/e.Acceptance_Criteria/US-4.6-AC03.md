# US-4.6-AC03: Plan or Start a Workout

---

**AC ID**: US-4.6-AC03  
**Story ID**: [US-4.6](../d.User_stories/US-4.6-reusable-workouts.md)  
**Status**: Verified  
**Priority**: Medium  
**Test Method**: Integration + component  
**Created**: 2026-12-04  
**Updated**: 2026-12-04

---

## Criterion

From a workout the athlete can see, **Plan** creates a planned, private session at the chosen time (`POST /api/v1/workouts/:id/plan`) with the workout's exercises, planned sets and blocks and none of what was actually done, outside any plan, recording the workout (`sessions.template_id`). For another athlete's workout the session also records the source session, so the creator's name can show on it. A time that overlaps another of the athlete's sessions is refused with `422 E.SESSION.SCHEDULE_CONFLICT`, and the dialog says so. **Start** plans the workout now and opens the live workout.

**SMART Criteria Checklist**:

- **Specific**: What the new session contains and records, and the conflict rule
- **Measurable**: Stored rows and status codes are asserted
- **Achievable**: Reuses the existing session copy
- **Relevant**: The point of a reusable workout
- **Time-bound**: N/A

## Test Method

Integration + component.

## Evidence Required

- `tests/backend/integration/workouts.integration.test.ts`: "plans one's own workout as a new private session linked to it"; "plans another athlete's public workout without their notes"; "refuses another athlete's private workout and an overlapping time"
- `tests/frontend/components/LibraryWorkouts.test.tsx`: "starts a workout now and opens the live workout"
- `tests/frontend/e2e/community.spec.cjs`: "save a workout to the Library and plan it again"

## Verification

Verified on 2026-12-28 against [CI run 52328258659](https://github.com/Konstantinospil/FitVibe/actions/runs/52328258659) (pull request #809 at `d22f8cbd`, all jobs green), with the tests named above.

## Related Artifacts

- **Story**: [US-4.6](../d.User_stories/US-4.6-reusable-workouts.md)
- **Epic**: [E4](../b.Epics/E4-planner-completion.md)
- **Requirement**: [FR-004](../a.Requirements/FR-004-planner.md)
- **ADR**: [ADR-052](../../2.Technical_Design_Document/2.f.Architectural_Decision_Documentation/ADR-052-reusable-workouts.md)

---

**Last Updated**: 2026-12-28
