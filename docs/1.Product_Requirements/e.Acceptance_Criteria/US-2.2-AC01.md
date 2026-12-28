# US-2.2-AC01: Public Exercise Search

---

**AC ID**: US-2.2-AC01  
**Story ID**: [US-2.2](../d.User_stories/US-2.2-exercise-search.md)  
**Status**: Approved  
**Priority**: Medium  
**Test Method**: E2E  
**Created**: 2025-01-21  
**Updated**: 2025-12-14  
**Completed**: 2025-12-14

---

## Criterion

Users can search public exercises via GET /api/v1/exercises?is_public=true&q=searchterm with pagination (default 20, max 100).

**SMART Criteria Checklist**:

- **Specific**: Clear API endpoint, query parameter, and pagination
- **Measurable**: Pagination default 20, max 100
- **Achievable**: Standard search and pagination pattern
- **Relevant**: Core functionality for exercise discovery
- **Time-bound**: N/A

## Test Method

E2E tests verify search functionality.

## Evidence Required

- `tests/backend/integration/exercise-search.integration.test.ts`: "finds public exercises page by page, 20 at a time and at most 100 (US-2.2-AC01)"

## Verification

The test is new; it needs its first CI run.

## Related Artifacts

- **Story**: [US-2.2](../d.User_stories/US-2.2-exercise-search.md)
- **Epic**: [E2](../b.Epics/E2-exercise-library.md)
- **Requirement**: [FR-010](../a.Requirements/FR-010-exercise-library.md)
- **PRD Reference**: PRD §Exercise Library
- **TDD Reference**: TDD §Exercise Library

---

**Last Updated**: 2026-12-28
