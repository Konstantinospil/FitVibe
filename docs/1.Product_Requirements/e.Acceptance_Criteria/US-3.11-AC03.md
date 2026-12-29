# US-3.11-AC03: Personal data

---

**AC ID**: US-3.11-AC03  
**Story ID**: [US-3.11](../d.User_stories/US-3.11-share-links.md)  
**Status**: Verified  
**Priority**: High  
**Test Method**: Integration  
**Created**: 2026-12-27  
**Updated**: 2026-12-28

---

## Criterion

The data export contains the athlete's share links, and deleting the account deletes them.

## Evidence Required

- `tests/backend/integration/share-links.integration.test.ts`

## Verification

Verified on 2026-12-28 against [CI run 52193602314](https://github.com/Konstantinospil/FitVibe/actions/runs/52193602314) (pull request #809 at `d6936785`, all jobs green), with the tests named above.

---

**Last Updated**: 2026-12-28
