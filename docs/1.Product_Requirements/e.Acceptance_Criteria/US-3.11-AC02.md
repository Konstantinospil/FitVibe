# US-3.11-AC02: Open a link

---

**AC ID**: US-3.11-AC02  
**Story ID**: [US-3.11](../d.User_stories/US-3.11-share-links.md)  
**Status**: Proposed  
**Priority**: High  
**Test Method**: Integration  
**Created**: 2026-12-27  
**Updated**: 2026-12-27

---

## Criterion

A signed-in athlete who opens a valid link sees the title, the owner's name and the planned exercises and sets. The answer never contains what the owner did, their notes or their photos. A wrong or revoked link, a private, reopened or deleted workout, a block in either direction, and an owner without an active adult account all give the same `404`. Creating, opening and revoking are recorded in the audit log without the token. The token is not part of any address a server sees, so no log keeps it.

## Evidence Required

- `tests/backend/integration/share-links.integration.test.ts`

---

**Last Updated**: 2026-12-27
