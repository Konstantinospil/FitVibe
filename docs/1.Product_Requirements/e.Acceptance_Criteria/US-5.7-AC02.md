# US-5.7-AC02: Planned Work Stays

---

**AC ID**: US-5.7-AC02  
**Story ID**: [US-5.7](../d.User_stories/US-5.7-correct-a-finished-workout.md)  
**Status**: Proposed  
**Priority**: High  
**Test Method**: Integration  
**Created**: 2026-12-28  
**Updated**: 2026-12-28

---

## Criterion

A planned set or exercise can't be removed (`422 E.SESSION.PLANNED_WORK`); its sets can be marked as skipped, and the plan stays next to them. Work that the athlete added, or logged without a target, can be removed. An exercise of a block keeps one set per round. A logged workout moves in the calendar with its corrected time; a planned one keeps its planned time.

## Evidence Required

- `tests/backend/integration/session-correction.integration.test.ts`

---

**Last Updated**: 2026-12-28
