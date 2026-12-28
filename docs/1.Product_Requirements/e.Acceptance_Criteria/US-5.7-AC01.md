# US-5.7-AC01: Corrected in One Step

---

**AC ID**: US-5.7-AC01  
**Story ID**: [US-5.7](../d.User_stories/US-5.7-correct-a-finished-workout.md)  
**Status**: Proposed  
**Priority**: High  
**Test Method**: Integration  
**Created**: 2026-12-28  
**Updated**: 2026-12-28

---

## Criterion

The owner of a completed workout corrects it with one request, `POST /api/v1/sessions/:id/correct`: the values of sets, whether a set was done, added and removed sets and exercises, and when the workout took place. Either all of it is saved or nothing. The workout stays completed and keeps its finish time (unless that is what is corrected), outcome, share, nods and comments. Its points are recalculated, and only once. The audit log records who corrected what. Someone else gets `404`, and a workout that isn't completed `409`.

## Evidence Required

- `tests/backend/integration/session-correction.integration.test.ts`

---

**Last Updated**: 2026-12-28
