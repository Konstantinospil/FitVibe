# US-2.2-AC02: Exercise Search Filtering

---

**AC ID**: US-2.2-AC02  
**Story ID**: [US-2.2](../d.User_stories/US-2.2-exercise-search.md)  
**Status**: Approved  
**Priority**: Medium  
**Test Method**: E2E  
**Created**: 2025-01-21  
**Updated**: 2025-12-14  
**Completed**: 2025-12-14

---

## Criterion

Exercise search supports filtering by category (type_code), muscle_group, equipment, and tags; filters can be combined.

**SMART Criteria Checklist**:

- **Specific**: Clear filter options and combination capability
- **Measurable**: Filters work individually and in combination
- **Achievable**: Standard filtering pattern
- **Relevant**: Enhances search functionality
- **Time-bound**: N/A

## Test Method

E2E tests verify filtering functionality.

## Evidence Required

- `tests/backend/integration/exercise-search.integration.test.ts`: "filters by type, muscle group, equipment and tags, also combined (US-2.2-AC02)"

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
