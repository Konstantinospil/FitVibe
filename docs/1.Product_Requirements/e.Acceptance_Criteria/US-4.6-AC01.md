# US-4.6-AC01: Save a Session as a Workout

---

**AC ID**: US-4.6-AC01  
**Story ID**: [US-4.6](../d.User_stories/US-4.6-reusable-workouts.md)  
**Status**: Verified  
**Priority**: Medium  
**Test Method**: Integration + component  
**Created**: 2026-12-04  
**Updated**: 2026-12-04

---

## Criterion

Given one of the athlete's own sessions with at least one exercise, that has not been canceled, when they choose **Save as workout** (`POST /api/v1/workouts` with the session id and an optional name), then a private workout is created that points to that session's planned structure, named after the session's title unless a name is given (trimmed, at most the configured length), and the session page then says the session is in the Library. Saving the same session again returns the existing workout instead of a second one (`200` instead of `201`). Another athlete's session and a canceled session (canceling deletes it) are not found (`404`); a session without exercises is refused (`422`).

**SMART Criteria Checklist**:

- **Specific**: The route, defaults and every refusal are named
- **Measurable**: Status codes and stored rows are asserted
- **Achievable**: One new table pointing at existing sessions
- **Relevant**: The entry point to reusable workouts
- **Time-bound**: N/A

## Test Method

Integration + component.

## Evidence Required

- `tests/backend/integration/workouts.integration.test.ts`: "saves a session once, private, named after its title"; "refuses another athlete's session, a canceled one and one without exercises"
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
