# US-3.10-AC02: Own list of blocked athletes

---

**AC ID**: US-3.10-AC02  
**Story ID**: [US-3.10](../d.User_stories/US-3.10-blocking-athletes.md)  
**Status**: Verified  
**Priority**: High  
**Test Method**: Integration  
**Created**: 2026-12-27  
**Updated**: 2026-12-28

---

## Criterion

`GET /api/v1/feed/blocks` returns only the signed-in athlete's own blocks, newest first, one page at a time (20 by default, at most 100) with the total. Nobody can read another athlete's list or learn from it who blocked them. Accounts that are no longer active stay in the list, so that every block can be taken back.

## Evidence Required

- `tests/backend/integration/blocked-athletes.integration.test.ts`

## Verification

Verified on 2026-12-28 against [CI run 52193602314](https://github.com/Konstantinospil/FitVibe/actions/runs/52193602314) (pull request #809 at `d6936785`, all jobs green), with the tests named above.

---

**Last Updated**: 2026-12-28
