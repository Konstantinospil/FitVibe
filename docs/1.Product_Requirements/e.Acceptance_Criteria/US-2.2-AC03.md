# US-2.2-AC03: Exercise Search Sorting

---

**AC ID**: US-2.2-AC03  
**Story ID**: [US-2.2](../d.User_stories/US-2.2-exercise-search.md)  
**Status**: Approved  
**Priority**: Medium  
**Test Method**: E2E  
**Created**: 2025-01-21  
**Updated**: 2026-12-30  
**Completed**: 2025-12-14

---

## Criterion

Search results are sorted by best match with the name; without a search term, exercises are sorted by name. Empty results return an empty array with 200 status.

**SMART Criteria Checklist**:

- **Specific**: Clear sorting options and empty result handling
- **Measurable**: Results sorted correctly, empty array with 200 status
- **Achievable**: Standard sorting pattern
- **Relevant**: Improves search usability
- **Time-bound**: N/A

## Test Method

E2E tests verify sorting functionality.

## Evidence Required

- `tests/backend/integration/exercise-search.integration.test.ts`: "answers a search without a hit with an empty list and 200"

## Verification

Not met: results are sorted by name. Sorting by best match is #382. Sorting by date was dropped on 2026-12-30 (ADR-084).

## Related Artifacts

- **Story**: [US-2.2](../d.User_stories/US-2.2-exercise-search.md)
- **Epic**: [E2](../b.Epics/E2-exercise-library.md)
- **Requirement**: [FR-010](../a.Requirements/FR-010-exercise-library.md)
- **PRD Reference**: PRD §Exercise Library
- **TDD Reference**: TDD §Exercise Library

---

**Last Updated**: 2026-12-30
