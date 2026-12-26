# ADR-069: Start without a workout, and guided rounds

**Date:** 2026-12-26
**Status:** Proposed
**Author:** FitVibe team (drafted with Claude)
**Cross-References:** ADR-043 (live workout commands), ADR-046 (interval and circuit blocks), ADR-042 (set prescription and performed work), issues #290, #287, #288

---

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
   - Home has a **Start** action that leads there.
2. **A block's exercises take turns, round by round.** The set to do now is ordered by the block's place in the workout, then by round (the set's order), then by exercise. Flat exercises keep their order. The server decides (`currentSetId`), and the client shows the same order (`openPositions`).
3. **Rest between rounds.** When the next set opens a later round of the same block, its rest is the block's `round_rest_sec`. It replaces the set's own rest and isn't added to it. Without one, the set's rest applies. A rest sent with the recorded set still comes first.
4. **A block with `work_sec` runs by itself.**
   - The timer counts the round's work down. At zero, the values on screen are saved as completed; the rest then starts from the server's timestamp as after any set.
   - This happens only if the page showed the round running. A round that ran out while the page was closed waits for the athlete, because nobody knows whether it was done.
   - Pausing stops the countdown. Every recorded round can be corrected, and Complete set, Skip set and Restart timer work as before.
5. **No schema or API change.** The rules use the columns of ADR-043 and ADR-046.

## Consequences

- A workout with a block that is in progress during the update continues with the lowest open round.
- The clock needs the page open. A phone that locks its screen may stop it, and the round is then saved when the page wakes up. Keeping the screen on and sounds are not part of this decision.
- Blocks still can't be created in the manual Log (ADR-046).
