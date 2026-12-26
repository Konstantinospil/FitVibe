# US-3.9-AC02: Own Place, Scopes and Periods

---

**AC ID**: US-3.9-AC02  
**Story ID**: [US-3.9](../d.User_stories/US-3.9-leaderboards.md)  
**Status**: Verified  
**Priority**: High  
**Test Method**: Integration  
**Created**: 2026-12-22  
**Updated**: 2026-12-26

---

## Criterion

The viewer always sees their own rank and points, even when they have not opted in or stand beyond the listed places. "Everyone" ranks every opted-in athlete; "Following" ranks the viewer and the opted-in athletes they follow. Only points from the current calendar week or month (UTC) count.

## Evidence Required

`tests/backend/integration/leaderboard-follow.integration.test.ts`:

- returns the viewer's place beyond the limit;
- counts only the current period;
- limits the friends scope to followed athletes.

## Verification

Verified on 2026-12-26 against [CI run 52013575847](https://github.com/Konstantinospil/FitVibe/actions/runs/52013575847) (pull request #803 at `068e75f`, all jobs green).

- `tests/backend/integration/leaderboard-follow.integration.test.ts`: the viewer's own place, both boards, and the current period only

---

**Last Updated**: 2026-12-26
