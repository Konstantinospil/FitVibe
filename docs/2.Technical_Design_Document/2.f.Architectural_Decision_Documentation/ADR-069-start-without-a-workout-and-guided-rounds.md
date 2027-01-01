# ADR-069: Start without a workout, and guided rounds

**Date:** 2026-12-26
**Status:** Accepted (2026-12-26); §1 amended by [ADR-084](./ADR-084-library-nods-calendar-and-live-workout.md) (2026-12-30)
**Author:** FitVibe team (drafted with Claude)
**Cross-References:** ADR-043 (live workout commands), ADR-046 (interval and circuit blocks), ADR-042 (set prescription and performed work), issues #290, #287, #288

---

> **Amended by [ADR-084](./ADR-084-library-nods-calendar-and-live-workout.md) (2026-12-30):** only one session can be in progress, so `/start` no longer offers a choice. While the page is open, a sound marks the end of an exercise; with the screen off, the clock stays silent as described below. Not built yet (US-5.8, US-5.9).

## Context

Issue #290 was parked with four points open: `/start` without a workout, a guided interval clock, the rest between rounds, and evidence for the whole flow. The product owner asked on 26 December to finish it.

Two things did not work as the blocks of ADR-046 describe them:

- The live workout did all rounds of a block's first exercise before the second one, so a circuit was never trained as a circuit.
- `round_rest_sec` was stored and shown, but never used.

## Decision

1. **`/start` continues or creates.**
   - One workout in progress: it opens. Several: the athlete chooses.
   - None: the page offers an empty workout. It is a private session planned for now, started at once, and filled with the existing command for adding exercises (ADR-043).
   - Opening the page stores nothing; only the button does. A reload or a prefetch can't leave empty workouts behind.
   - Home and the feed offer **Start** only for a workout that exists. Home lists the workouts planned for today, each with Start; while one is in progress, it shows **Continue workout** instead, which leads to `/start`. A shared workout can be started from the feed: that makes a private copy planned for now and starts it. Without either, Home shows no Start.
   - If a workout was created but starting it fails, the live page opens and offers Start, so trying again never creates a second copy.
2. **A block's exercises take turns, round by round.** The set to do now is ordered by the block's place in the workout, then by round (the set's order), then by exercise. Flat exercises keep their order. The server decides (`currentSetId`), and the client shows the same order (`openPositions`).
3. **Rest between rounds.** When the next set opens a later round of the same block, its rest is the block's `round_rest_sec`. It replaces the set's own rest and isn't added to it: there is one break between rounds, as long as the athlete set it. Without one, the set's rest applies. A rest sent with the recorded set still comes first.
4. **A block with `work_sec` runs by itself.**
   - The timer counts the round's work down. At zero, the values on screen are saved as completed and the rest starts, because nobody can tap a phone in the middle of an interval.
   - **The rounds go on in the background.** Browsers stop the clock of a hidden page or a locked phone, so the page catches up when it returns: it saves each round that ran out, one after the other. The request carries `at_work_end`, and the server then counts from the moment the work time ran out (`set_started_at` plus `work_sec`, never later than now). Length, time and the following rest are those of the round, not of the return.
   - A round that ran out before the page was opened waits for the athlete, because nobody knows whether it was done. If saving fails, it waits too.
   - During timed rounds the page keeps the screen on (Screen Wake Lock), rest included, but not while paused and not for ordinary sets, to save battery. Without support the screen turns off as usual and the rounds are caught up.
   - Pausing stops the countdown. Every recorded round can be corrected, and Complete set, Skip set and Restart timer work as before.
5. **A workout doesn't end the login.** Athletes stay signed in as long as their refresh token lasts, renewed with every use. The app signs out only when the server refuses the renewal; no connection, a time-out, a rate limit or a server error no longer sign anyone out. Admin accounts keep their idle limit (#557): a workout must not hold a privileged session open.
6. **No schema change.** The rules use the columns of ADR-043 and ADR-046. The API gains one optional field, `at_work_end`, when recording a set.

## Consequences

- A workout with a block that is in progress during the update continues with the lowest open round.
- An athlete who stops without pausing finds the remaining rounds of the block saved as done when returning to the open page. They can be corrected or skipped.
- The clock is silent in the background: no sound or notification marks a round while the screen is off. That needs a native app or push messages and isn't part of this decision.
- If the phone's browser discards the page to free memory, reopening it counts as opening it: the rounds since then wait for the athlete.
- Blocks still can't be created in the manual Log (ADR-046).
