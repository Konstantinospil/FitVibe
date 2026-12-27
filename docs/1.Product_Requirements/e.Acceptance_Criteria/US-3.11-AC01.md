# US-3.11-AC01: Create and revoke

---

**AC ID**: US-3.11-AC01  
**Story ID**: [US-3.11](../d.User_stories/US-3.11-share-links.md)  
**Status**: Proposed  
**Priority**: High  
**Test Method**: Integration  
**Created**: 2026-12-27  
**Updated**: 2026-12-27

---

## Criterion

`POST /api/v1/share-links` returns `201` with a new link for the athlete's own completed workout, and `200` with the existing link when it already has one. Another athlete's workout answers `404`, an unfinished one `422`, and a restricted account gets `403`. A private workout becomes a link-only workout, and is private again once the link is revoked. Making the workout private or canceling it also ends the link. A revoked link never works again.

## Evidence Required

- `tests/backend/integration/share-links.integration.test.ts`
- `tests/backend/integration/age-based-access.integration.test.ts`

---

**Last Updated**: 2026-12-27
