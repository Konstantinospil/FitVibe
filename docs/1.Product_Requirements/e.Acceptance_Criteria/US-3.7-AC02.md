# US-3.7-AC02: Admin Moderation Queue

---

**AC ID**: US-3.7-AC02  
**Story ID**: [US-3.7](../d.User_stories/US-3.7-content-reporting.md)  
**Status**: Proposed  
**Priority**: Medium  
**Test Method**: Integration + E2E  
**Created**: 2025-01-21  
**Updated**: 2026-12-24

---

## Criterion

Reports appear in the backoffice moderation queue, newest first. `GET /api/v1/admin/reports` filters by status (`pending` by default) and answers one page (50 by default, at most 100) with the total; an invalid filter or page is refused (`400`). Only pending reports can be dismissed, or their content hidden or author banned.

**SMART Criteria Checklist**:

- **Specific**: Clear admin queue and API endpoint
- **Measurable**: Reports appear in queue, filtering and pagination work
- **Achievable**: Standard admin queue pattern
- **Relevant**: Enables content moderation
- **Time-bound**: N/A

## Test Method

Integration tests verify admin queue functionality and E2E tests verify complete workflow.

## Evidence Required

- `tests/backend/integration/content-moderation.integration.test.ts`
- `tests/backoffice/e2e/content-reports.spec.cjs`

## Verification

- [ ] Criterion is specific and measurable
- [ ] Test method is appropriate
- [ ] Evidence requirements are clear

## Related Artifacts

- **Story**: [US-3.7](../d.User_stories/US-3.7-content-reporting.md)
- **Epic**: [E3](../b.Epics/E3-sharing-and-community.md)
- **Requirement**: [FR-011](../a.Requirements/FR-011-sharing-and-community.md)
- **PRD Reference**: PRD §Sharing & Community
- **TDD Reference**: TDD §Sharing & Community

---

**Last Updated**: 2026-12-24  
**Verified By**: {Name/Team}  
**Verified Date**: {YYYY-MM-DD}
