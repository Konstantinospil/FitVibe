# US-5.7-AC03: Correct a Workout in the App

---

**AC ID**: US-5.7-AC03  
**Story ID**: [US-5.7](../d.User_stories/US-5.7-correct-a-finished-workout.md)  
**Status**: Verified  
**Priority**: High  
**Test Method**: Component + E2E  
**Created**: 2026-12-28  
**Updated**: 2026-12-28

---

## Criterion

A completed workout offers "Correct workout" to its owner. The page shows what was recorded, in the athlete's unit, and only what they change is sent. A failed save keeps the entries, and sending the same correction again adds nothing twice. Afterwards the workout opens again. The page works from 390 px and in all five languages.

## Evidence Required

- `tests/frontend/lib/sessions/correction.test.ts`
- `tests/frontend/pages/CorrectWorkout.test.tsx`
- `tests/frontend/e2e/session-detail.spec.cjs`: correct a completed workout

## Verification

Verified on 2026-12-28 against [CI run 52266292576](https://github.com/Konstantinospil/FitVibe/actions/runs/52266292576) (pull request #809 at `6b338cc2`, all jobs green), with the tests named above.

---

**Last Updated**: 2026-12-28
