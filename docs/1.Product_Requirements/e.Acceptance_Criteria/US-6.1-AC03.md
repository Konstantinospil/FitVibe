# US-6.1-AC03: Download in Settings

---

**AC ID**: US-6.1-AC03  
**Story ID**: [US-6.1](../d.User_stories/US-6.1-data-export.md)  
**Status**: Verified  
**Priority**: High  
**Test Method**: E2E DSR  
**Created**: 2026-12-28  
**Updated**: 2026-12-28

---

## Criterion

Settings has a "Your data" panel that says what the export contains, links to the privacy policy and downloads the file. It works from 390 px and in all five languages. If the download fails or was used twice within the hour, the panel says so. The dialog that withdraws the tracking consent offers the same download.

## Test Method

Component + E2E

## Evidence Required

- `tests/frontend/e2e/data-export.spec.cjs`
- `tests/frontend/components/DataExportButton.test.tsx`
- `tests/frontend/components/DailyTracking.test.tsx`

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
