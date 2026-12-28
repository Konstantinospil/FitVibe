# US-3.10-AC03: Block and unblock in the app

---

**AC ID**: US-3.10-AC03  
**Story ID**: [US-3.10](../d.User_stories/US-3.10-blocking-athletes.md)  
**Status**: Approved  
**Priority**: High  
**Test Method**: Component + E2E  
**Created**: 2026-12-27  
**Updated**: 2026-12-28

---

## Criterion

A shared workout of another athlete, and a comment of someone other than its owner, offers "Block", which asks for confirmation and says what it does; afterwards their shared workouts are gone from Home. The Social page, reached from the Dashboard, lists the blocked athletes with "Unblock", and has its own texts for loading, an error and an empty list, in all five languages.

## Evidence Required

- `tests/frontend/pages/SocialPages.test.tsx`
- `tests/frontend/components/FeedWorkoutDialog.test.tsx`
- `tests/frontend/e2e/social.spec.cjs`: blocks and unblocks an athlete

## Verification

The criterion was extended on 2026-12-28 with comments (ADR-074). Its earlier version was verified in CI run 52193602314; the new part needs a new run.

---

**Last Updated**: 2026-12-28
