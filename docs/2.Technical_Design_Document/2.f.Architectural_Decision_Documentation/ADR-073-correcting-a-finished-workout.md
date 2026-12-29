# ADR-073: Correcting a Finished Workout in One Step

**Date:** 2026-12-28
**Status:** Accepted (2026-12-28, by the product owner: athletes may correct a finished workout)
**Author:** FitVibe team (drafted with Claude)
**Cross-References:** #808 (A10), #341, #649, ADR-010, ADR-029, ADR-042, ADR-046, ADR-052, ADR-053, US-5.7

---

## Context

ADR-029 lets the owner correct a finished workout after reopening it. The server had `POST /sessions/:id/reopen`, but the app offered nothing. Building the app on top of it would have caused three problems:

- Reopening deletes the finish time. Finishing again records today, so a workout of last week would last for days.
- It takes the workout off the feed until it is finished again.
- A correction needs several requests. If the athlete leaves in between, the workout stays unfinished and without points.

## Decision

1. **`POST /sessions/:id/correct` changes a completed workout in one transaction.** The request holds only what changes: values and status of sets, added and removed sets and exercises, and when the workout took place. This is the explicit transition that ADR-029 asks for, in one step.
2. **The workout stays completed.** Its finish time, outcome, note, photo, share, nods, comments and link stay.
3. **Points are recalculated** from the corrected workout, like after reopening. Until then the page says that they are pending.
4. **What was planned stays.** A planned set can be marked as not done, but not removed. Work that the athlete added, or logged without a target, can be removed. An exercise of a block keeps one set per round.
5. **A logged workout moves in the calendar with its corrected time.** A workout that had been planned keeps its planned time. Pauses are kept: the corrected length is the time without them.
6. **Reopening stays available** in the API (ADR-075).

## Consequences

- **Database:** no change.
- **Backend:** `sessions.correction.service.ts`. The audit log records who corrected what, and the earlier start and finish.
- **Frontend:** the page `/sessions/:id/correct`, opened from a completed workout. It shares the fields of the manual Log.
- **Library workouts:** a workout saved from the corrected session follows ADR-052: exercises removed from the session are gone from it too.

## Alternatives considered

| Option                                               | Why not                                                                |
| ---------------------------------------------------- | ---------------------------------------------------------------------- |
| Reopen, edit and finish from the app                 | Loses the finish time and the share, and can stop halfway              |
| Let `PATCH /sessions/:id` change a completed workout | Replaces all exercises, so values the client doesn't know would vanish |
| No corrections                                       | A typing error would stay in points, records and charts                |
