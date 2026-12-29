# US-3.11-AC02: Open a link

---

**AC ID**: US-3.11-AC02  
**Story ID**: [US-3.11](../d.User_stories/US-3.11-share-links.md)  
**Status**: Verified  
**Priority**: High  
**Test Method**: Integration  
**Created**: 2026-12-27  
**Updated**: 2026-12-28

---

## Criterion

A signed-in athlete who opens a valid link sees the title, the owner's name and the planned exercises and sets. The answer never contains what the owner did, their notes or their photos. A wrong or revoked link, a private, reopened or deleted workout, a block in either direction, and an owner without an active adult account all give the same `404`. Creating, opening and revoking are recorded in the audit log without the token. The token is not part of any address a server sees, so no log keeps it.

## Evidence Required

- `tests/backend/integration/share-links.integration.test.ts`

## Verification

Verified on 2026-12-28 against [CI run 52193602314](https://github.com/Konstantinospil/FitVibe/actions/runs/52193602314) (pull request #809 at `d6936785`, all jobs green), with the tests named above.

---

**Last Updated**: 2026-12-28
