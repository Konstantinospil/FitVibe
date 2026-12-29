# US-3.11-AC04: Share links in the app

---

**AC ID**: US-3.11-AC04  
**Story ID**: [US-3.11](../d.User_stories/US-3.11-share-links.md)  
**Status**: Verified  
**Priority**: High  
**Test Method**: Component + E2E  
**Created**: 2026-12-27  
**Updated**: 2026-12-28

---

## Criterion

The page of a completed workout lets its owner create, copy and revoke the link. The Social page lists all open links with "Copy" and "Revoke". Someone who opens a link without being signed in sees the sign-in page and nothing of the workout, and lands on the workout after signing in. All texts exist in five languages.

## Evidence Required

- `tests/frontend/pages/SocialPages.test.tsx`
- `tests/frontend/lib/auth/returnPath.test.ts`
- `tests/frontend/e2e/social.spec.cjs`: from creating the link to opening it as another athlete, and again after it was revoked

## Verification

Verified on 2026-12-28 against [CI run 52193602314](https://github.com/Konstantinospil/FitVibe/actions/runs/52193602314) (pull request #809 at `d6936785`, all jobs green), with the tests named above.

---

**Last Updated**: 2026-12-28
