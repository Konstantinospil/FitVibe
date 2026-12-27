# US-3.10-AC01: Effect of a block

---

**AC ID**: US-3.10-AC01  
**Story ID**: [US-3.10](../d.User_stories/US-3.10-blocking-athletes.md)  
**Status**: Proposed  
**Priority**: High  
**Test Method**: Integration  
**Created**: 2026-12-27  
**Updated**: 2026-12-27

---

## Criterion

While the block exists, neither athlete can see the other's shared workouts, follower lists or share links, follow the other, or copy, nod or comment on their workouts. Follows between the two have no effect and are not counted; they count again after the block is taken back. Blocking twice changes nothing, and an athlete can't block themselves.

## Evidence Required

- `tests/backend/integration/` tests for the feed, follower lists, leaderboards and share links with a block between two athletes

---

**Last Updated**: 2026-12-27
