# ADR-074: A Block Hides Comments Everywhere and Ends Follows

**Date:** 2026-12-28
**Status:** Accepted (2026-12-28, by the product owner)
**Author:** FitVibe team (drafted with Claude)
**Cross-References:** #808 (A7), ADR-010, ADR-055, ADR-071, US-3.4, US-3.5, US-3.10

---

## Context

ADR-071 gave the app a way to block another athlete. Two effects were still open:

- Comments of a blocked athlete under a third athlete's workout stayed visible.
- A block only hid the follows between the two athletes. They came back after unblocking.

## Decision

1. **Two athletes with a block between them don't see each other's comments**, wherever they are. The number of comments leaves them out too. Everybody else, the workout's owner included, still sees them.
2. **"Block" is also offered on a comment**, except when its author owns the workout: that athlete can be blocked from the workout itself.
3. **A block ends the follows between the two, in both directions.** After unblocking, each has to follow again.

## Consequences

- **Database:** migration `202612280001` ends follows that a block already hid. It can't bring them back when rolled back.
- **Backend:** comments and their count use the shared block filter (ADR-055). A block and a follow between the same two athletes run one after the other, so no follow can remain.
- **Frontend:** "Block" on comments. The confirmation says that comments are hidden and follows end for good.
- **Badges for following** stay: they were earned.

## Alternatives considered

| Option                                      | Why not                                                       |
| ------------------------------------------- | ------------------------------------------------------------- |
| Hide comments only under one's own workouts | The athlete would still meet the person they blocked          |
| Hide the comments from everybody            | One athlete would decide what others can read                 |
| Follows come back after unblocking          | Someone would follow again without either athlete choosing it |
