# US-3.9-AC01: Opt-in and Exclusions

---

**AC ID**: US-3.9-AC01  
**Story ID**: [US-3.9](../d.User_stories/US-3.9-leaderboards.md)  
**Status**: Proposed  
**Priority**: High  
**Test Method**: Integration  
**Created**: 2026-12-22  
**Updated**: 2026-12-22

---

## Criterion

An athlete appears on another athlete's leaderboard only after turning on "Show me on leaderboards", which is off by default. Turning it off removes them on the next request. Accounts that are not active, and athletes with a block in either direction, never appear.

## Evidence Required

`tests/backend/integration/leaderboard-follow.integration.test.ts`:

- shows only opted-in athletes, and drops one who opts out;
- leaves out suspended and blocked athletes.

---

**Last Updated**: 2026-12-22
