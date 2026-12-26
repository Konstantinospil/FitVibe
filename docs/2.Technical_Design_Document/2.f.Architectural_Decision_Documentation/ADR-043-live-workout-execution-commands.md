# ADR-043: Live workout execution commands

**Date:** 2026-11-27
**Status:** Accepted
**Author:** FitVibe team (drafted with Claude)
**Cross-References:** ADR-042 (set prescription and performed work), ADR-029 (state ownership), ADR-007 (idempotency), Issues #365, #290, #364, ADR-052 (saved workouts), migrations `202611270002_live_execution_state.ts`, `202612240005_add_set_work_time.ts`

---

## Context

ADR-042 separated a set's prescription from performed work and added the `stopped_early` outcome. Today an athlete can start a planned workout, but cannot record sets, pause, adjust the workout while training, or finish it from the app. Issue #365 asks for a server-authoritative execution flow:

- the client must not derive the current order or state on its own;
- retries must not duplicate work;
- elapsed time must come from timestamps, not from a browser counter.

## Decision

1. **Small commands, not array replacement.** A workout in progress is changed through dedicated commands. Each one works on a session the athlete owns that is `in_progress` (otherwise `409 E.SESSION.NOT_ACTIVE`, or 404 for someone else's session). Each runs in one transaction with the session row locked, and returns the whole session.
   - `PATCH /sessions/{id}/sets/{setId}` records (`completed`), corrects or skips (`skipped`) a set. A correction keeps the first `recorded_at`. Skipping clears the performed values. The prescription is never changed.
   - `POST /sessions/{id}/exercises/{exerciseId}/sets` adds a planned set with `source = added`. It brings a skipped exercise back.
   - `POST /sessions/{id}/exercises` adds an exercise with `source = added`, with one empty planned set. `position` is `end` (default) or `now`: before the exercise that is due, or before its whole block (ADR-046), and everything from there on moves one place back (2026-12-24).
   - `POST /sessions/{id}/exercises/{exerciseId}/skip` marks the exercise skipped, and its remaining planned sets skipped.
   - `POST /sessions/{id}/pause` and `/resume`.
2. **Idempotency.**
   - Recording, skipping, pausing and resuming give the same result when repeated.
   - Adding a set or an exercise accepts an `Idempotency-Key` (ADR-007).
3. **Time comes from timestamps.**
   - `sessions.paused_at` marks an open pause, and `sessions.paused_seconds` sums the finished ones. Active time = (completed_at or now) − started_at − paused_seconds − open pause.
   - Finishing while paused closes the pause.
   - Rest is not stored as a state. `sessions.set_started_at` says when the set to do now starts: after a recorded set, that is the end of its rest (`rest_sec`, performed or planned). While it lies in the future the client counts the rest down; afterwards it shows the time spent on the set (2026-12-24).
   - The set timer moves only when another set becomes due. Corrections and work added for later leave it alone. A pause is left out of it; a rest goes on during a pause.
   - `POST /sessions/{id}/set-timer/restart` starts it again, also to cut a rest short. Recorded sets and the workout's own times never change.
   - `exercise_sets.work_sec` stores the seconds worked on a set when it is completed as the due one: the set timer without rest and pauses. A correction keeps it, skipping clears it, and a set recorded any other way has none. The time on an exercise is the sum of its sets (2026-12-24).
4. **Exercise state.** `session_exercises.status` is `planned` or `skipped`, and `session_exercises.source` is `prescribed` or `added`. Whether an exercise is done is derived from its sets.
5. **Finishing and discarding reuse existing paths.**
   - `PATCH /sessions/{id}` with `status: completed` and an optional `completion_outcome` finishes the workout. Unrecorded planned sets stay planned and never score (ADR-042).
   - `DELETE /sessions/{id}` discards it, as a soft delete.
6. **Rate limit.** The commands share the `sessions_execution` policy (120 per minute), because a workout produces one call per set.

## Consequences

- The Start screen can resume after a reload from the server's state alone.
- **Start screen (`/start/:id`).** Start on the session page opens it, and a workout in progress shows Continue workout there.
  - The current set is the first `planned` set of an exercise that is not skipped, in server order. A block's exercises take turns, round by round (ADR-069).
  - Its fields are the metrics it has a target for (reps and load when it has none), prefilled from the target.
  - The screen sends one command per action and replaces its cached session with the returned one.
  - The next set is shown with its target. Sets and exercises with `source = added` are marked as added here and on the session page (2026-12-24).
  - A recorded or skipped set can be corrected from the plan while the workout runs: the form starts from what was recorded, and the set that was due shows as next (2026-12-24).
  - Set entry waits while paused, so recorded work is never stamped inside a pause.
  - The screen shows how many sets are done of all, the time on the set and on its exercise, and each recorded set's time (2026-12-24).
  - After a failed command or finish, the session is loaded again: a change whose answer was lost shows up instead of being sent twice, and a workout that ended elsewhere opens its page (2026-12-24).
  - Only the clocks render every second, not the page (2026-12-24).
  - The finish dialog sums up training time, exercises, sets and added work (2026-12-24).
  - The timers and the rest countdown come from `started_at`, `paused_*` and `set_started_at`.
  - Finish offers save as completed, save as stopped early, or discard after a second confirmation.
  - The Log and the Start screen share the set fields and their validation (`lib/forms/setMetrics.ts`).
- Order is server-authoritative: an added set goes to the end of its exercise, an added exercise to the current place or the end of the workout.
- **Still to come:**
  - Raw vs Adjusted effective prescriptions (#364) build on `planned_*` and are fixed at start (Milestone 6);
  - assistance (assisted work) isn't modelled as a metric.
