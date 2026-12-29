# US-6.1-AC01: Data Export Generation

---

**AC ID**: US-6.1-AC01  
**Story ID**: [US-6.1](../d.User_stories/US-6.1-data-export.md)  
**Status**: Verified  
**Priority**: High  
**Test Method**: E2E DSR  
**Created**: 2025-01-21  
**Updated**: 2026-12-28

---

## Criterion

A signed-in athlete downloads everything FitVibe stores about them with `GET /api/v1/users/me/export`: a ZIP file with `user_data.json` and their images. Every table that refers to a user is exported or excluded with a reason, and a test compares this with the database. The export names the privacy policy, which explains purposes, recipients, storage periods and rights. Requesting and completing an export is recorded in the audit log.

## Test Method

Integration + E2E

## Evidence Required

- `tests/backend/integration/data-export.integration.test.ts`
- `tests/backend/integration/progress-photos.integration.test.ts`: the images
- `tests/frontend/e2e/data-export.spec.cjs`: the file is opened

## Verification

Verified on 2026-12-28 against [CI run 52300885761](https://github.com/Konstantinospil/FitVibe/actions/runs/52300885761) (pull request #809 at `424595f3`, all jobs green), with the tests named above.

## Related Artifacts

- **Story**: [US-6.1](../d.User_stories/US-6.1-data-export.md)
- **Epic**: [E6](../b.Epics/E6-privacy-and-gdpr.md)
- **Requirement**: [NFR-002](../a.Requirements/NFR-002-privacy.md)
- **PRD Reference**: PRD §Privacy
- **TDD Reference**: TDD §Privacy

---

**Last Updated**: 2026-12-28  
**Verified By**: {Name/Team}  
**Verified Date**: {YYYY-MM-DD}
