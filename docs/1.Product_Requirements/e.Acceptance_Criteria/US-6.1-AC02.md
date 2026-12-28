# US-6.1-AC02: Private Direct Download

---

**AC ID**: US-6.1-AC02  
**Story ID**: [US-6.1](../d.User_stories/US-6.1-data-export.md)  
**Status**: Verified  
**Priority**: High  
**Test Method**: E2E DSR  
**Created**: 2025-01-21  
**Updated**: 2026-12-28

---

## Criterion

The export goes only to the signed-in athlete, directly in the answer. No copy or download link stays on the server or in a cache (ADR-076). It holds no passwords, codes, tokens or data of other athletes. An athlete can download it twice an hour.

## Test Method

Integration + E2E

## Evidence Required

- `tests/backend/integration/data-export.integration.test.ts`
- `tests/backend/modules/users/users.controller.test.ts`: no caching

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
