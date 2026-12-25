# US-3.9-AC02: Own Place, Scopes and Periods

---

**AC ID**: US-3.9-AC02  
**Story ID**: [US-3.9](../d.User_stories/US-3.9-leaderboards.md)  
**Status**: Proposed  
**Priority**: High  
**Test Method**: Integration  
**Created**: 2026-12-22  
**Updated**: 2026-12-22

---

## Criterion

The viewer always sees their own rank and points, even when they have not opted in or stand beyond the listed places. "Everyone" ranks every opted-in athlete; "Following" ranks the viewer and the opted-in athletes they follow. Only points from the current calendar week or month (UTC) count.

## Evidence Required

`tests/backend/integration/leaderboard-follow.integration.test.ts`:

- returns the viewer's place beyond the limit;
- counts only the current period;
- limits the friends scope to followed athletes.

---

**Last Updated**: 2026-12-22
