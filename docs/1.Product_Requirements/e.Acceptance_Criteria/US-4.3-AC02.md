# US-4.3-AC02: Client-Side Conflict Detection

---

**AC ID**: US-4.3-AC02  
**Story ID**: [US-4.3](../d.User_stories/US-4.3-drag-and-drop-scheduling.md)  
**Status**: Verified  
**Priority**: Medium  
**Test Method**: Unit + E2E  
**Created**: 2025-01-21  
**Updated**: 2025-01-21

---

## Criterion

Overlapping sessions detected client-side before save with actionable error message and visual highlight of conflicts.

**SMART Criteria Checklist**:

- **Specific**: Clear conflict detection requirements
- **Measurable**: Conflicts detected client-side, error message shown, visual highlight present
- **Achievable**: Standard conflict detection approach
- **Relevant**: User experience and data integrity
- **Time-bound**: Before save

## Test Method

Unit and E2E tests verify client-side conflict detection and UI feedback.

## Evidence Required

- `tests/frontend/e2e/calendar-scheduling.spec.cjs`: "conflicts are refused before saving, and the server re-validates with 422"
- `tests/frontend/pages/Calendar.test.tsx`: "highlights a conflict while hovering and refuses the drop before saving"

## Verification

Verified on 2026-12-28 against [CI run 52328258659](https://github.com/Konstantinospil/FitVibe/actions/runs/52328258659) (pull request #809 at `d22f8cbd`, all jobs green), with the tests named above.

## Related Artifacts

- **Story**: [US-4.3](../d.User_stories/US-4.3-drag-and-drop-scheduling.md)
- **Epic**: [E4](../b.Epics/E4-planner-completion.md)
- **Requirement**: [FR-004](../a.Requirements/FR-004-planner.md)
- **PRD Reference**: PRD §Planner
- **TDD Reference**: TDD §Planner

---

**Last Updated**: 2026-12-28
