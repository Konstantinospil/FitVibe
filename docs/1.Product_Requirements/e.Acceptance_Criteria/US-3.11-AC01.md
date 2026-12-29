# US-3.11-AC01: Create and revoke

---

**AC ID**: US-3.11-AC01  
**Story ID**: [US-3.11](../d.User_stories/US-3.11-share-links.md)  
**Status**: Verified  
**Priority**: High  
**Test Method**: Integration  
**Created**: 2026-12-27  
**Updated**: 2026-12-28

---

## Criterion

`POST /api/v1/share-links` returns `201` with a new link for the athlete's own completed workout, and `200` with the existing link when it already has one. Another athlete's workout answers `404`, an unfinished one `422`, and a restricted account gets `403`. A private workout becomes a link-only workout, and is private again once the link is revoked. Making the workout private or canceling it also ends the link. A revoked link never works again.

## Evidence Required

- `tests/backend/integration/share-links.integration.test.ts`
- `tests/backend/integration/age-based-access.integration.test.ts`

## Verification

Verified on 2026-12-28 against [CI run 52193602314](https://github.com/Konstantinospil/FitVibe/actions/runs/52193602314) (pull request #809 at `d6936785`, all jobs green), with the tests named above.

---

**Last Updated**: 2026-12-28
