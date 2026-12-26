# US-3.9-AC01: Opt-in and Exclusions

---

**AC ID**: US-3.9-AC01  
**Story ID**: [US-3.9](../d.User_stories/US-3.9-leaderboards.md)  
**Status**: Verified  
**Priority**: High  
**Test Method**: Integration  
**Created**: 2026-12-22  
**Updated**: 2026-12-26

---

## Criterion

An athlete appears on another athlete's leaderboard only after turning on "Show me on leaderboards", which is off by default. Turning it off removes them on the next request. Accounts that are not active, and athletes with a block in either direction, never appear.

## Evidence Required

`tests/backend/integration/leaderboard-follow.integration.test.ts`:

- shows only opted-in athletes, and drops one who opts out;
- leaves out suspended and blocked athletes.

## Verification

Verified on 2026-12-26 against [CI run 52013575847](https://github.com/Konstantinospil/FitVibe/actions/runs/52013575847) (pull request #803 at `068e75f`, all jobs green).

- `tests/backend/integration/leaderboard-follow.integration.test.ts`: off by default, on, and off again; suspended and blocked athletes stay out

---

**Last Updated**: 2026-12-26
