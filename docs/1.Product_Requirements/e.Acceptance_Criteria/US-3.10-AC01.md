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

While the block exists, neither athlete can see the other's shared workouts, follower lists or share links, follow the other, or copy, nod or comment on their workouts. Follows between the two have no effect and are not counted; they count again after the block is taken back. Blocking twice changes nothing, and an athlete can't block themselves.

## Evidence Required

- `tests/backend/integration/` tests for the feed, follower lists, leaderboards and share links with a block between two athletes

## Verification

Verified on 2026-12-28 against [CI run 52193602314](https://github.com/Konstantinospil/FitVibe/actions/runs/52193602314) (pull request #809 at `d6936785`, all jobs green), with the tests named above.

---

**Last Updated**: 2026-12-28
