# US-3.10-AC02: Own list of blocked athletes

---

**AC ID**: US-3.10-AC02  
**Story ID**: [US-3.10](../d.User_stories/US-3.10-blocking-athletes.md)  
**Status**: Proposed  
**Priority**: High  
**Test Method**: Integration  
**Created**: 2026-12-27  
**Updated**: 2026-12-27

---

## Criterion

`GET /api/v1/feed/blocks` returns only the signed-in athlete's own blocks, newest first, one page at a time (20 by default, at most 100) with the total. Nobody can read another athlete's list or learn from it who blocked them. Accounts that are no longer active stay in the list, so that every block can be taken back.

## Evidence Required

- `tests/backend/integration/blocked-athletes.integration.test.ts`

---

**Last Updated**: 2026-12-27
