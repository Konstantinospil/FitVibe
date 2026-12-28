# US-3.10-AC01: Effect of a block

---

**AC ID**: US-3.10-AC01  
**Story ID**: [US-3.10](../d.User_stories/US-3.10-blocking-athletes.md)  
**Status**: Verified  
**Priority**: High  
**Test Method**: Integration  
**Created**: 2026-12-27  
**Updated**: 2026-12-28

---

## Criterion

While the block exists, neither athlete can see the other's shared workouts, follower lists or share links, follow the other, or copy, nod or comment on their workouts. Neither sees the other's comments, also not under a third athlete's workout, and the number of comments leaves them out; everybody else still sees them. A block ends the follows between the two in both directions, and they don't come back when it is taken back (ADR-074). Blocking twice changes nothing, and an athlete can't block themselves.

## Evidence Required

- `tests/backend/integration/blocked-athletes.integration.test.ts`: comments and follows
- `tests/backend/integration/` tests for the feed, follower lists, leaderboards and share links with a block between two athletes

## Verification

Verified on 2026-12-28 against [CI run 52266292576](https://github.com/Konstantinospil/FitVibe/actions/runs/52266292576) (pull request #809 at `6b338cc2`, all jobs green), with the tests named above.

---

**Last Updated**: 2026-12-28
