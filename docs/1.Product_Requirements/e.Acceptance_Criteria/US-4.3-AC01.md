# US-4.3-AC01: Drag-and-Drop Performance

---

**AC ID**: US-4.3-AC01  
**Story ID**: [US-4.3](../d.User_stories/US-4.3-drag-and-drop-scheduling.md)  
**Status**: Verified  
**Priority**: Medium  
**Test Method**: E2E  
**Created**: 2025-01-21  
**Updated**: 2025-01-21

---

## Criterion

Drag-and-drop scheduling updates session planned_at without full page reload; calendar re-renders within ≤150ms on modern desktop.

**SMART Criteria Checklist**:

- **Specific**: Clear performance requirement for drag-and-drop
- **Measurable**: Re-render ≤150ms, no full page reload
- **Achievable**: Standard drag-and-drop optimization approach
- **Relevant**: User experience and performance
- **Time-bound**: ≤150ms re-render

## Test Method

E2E tests measure drag-and-drop performance and verify no page reload.

## Evidence Required

- `tests/frontend/e2e/calendar-scheduling.spec.cjs`: "month view: drag a workout to another day, keeping its time, within the re-render budget"
- `tests/frontend/pages/Calendar.test.tsx`: "drags a session onto another day, keeping its time, without reloading the page"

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
