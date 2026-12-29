# US-3.10-AC03: Block and unblock in the app

---

**AC ID**: US-3.10-AC03  
**Story ID**: [US-3.10](../d.User_stories/US-3.10-blocking-athletes.md)  
**Status**: Verified  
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

Verified on 2026-12-28 against [CI run 52266292576](https://github.com/Konstantinospil/FitVibe/actions/runs/52266292576) (pull request #809 at `6b338cc2`, all jobs green), with the tests named above.

---

**Last Updated**: 2026-12-28
