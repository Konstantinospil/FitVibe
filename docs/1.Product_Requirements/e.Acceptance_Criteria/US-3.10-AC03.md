# US-3.10-AC03: Block and unblock in the app

---

**AC ID**: US-3.10-AC03  
**Story ID**: [US-3.10](../d.User_stories/US-3.10-blocking-athletes.md)  
**Status**: Proposed  
**Priority**: High  
**Test Method**: Component + E2E  
**Created**: 2026-12-27  
**Updated**: 2026-12-27

---

## Criterion

A shared workout of another athlete offers "Block", which asks for confirmation and says what it does; afterwards their shared workouts are gone from Home. The Social page, reached from the Dashboard, lists the blocked athletes with "Unblock", and has its own texts for loading, an error and an empty list, in all five languages.

## Evidence Required

- `tests/frontend/pages/SocialPages.test.tsx`
- `tests/frontend/components/FeedWorkoutDialog.test.tsx`
- `tests/frontend/e2e/social.spec.cjs`: blocks and unblocks an athlete

---

**Last Updated**: 2026-12-27
