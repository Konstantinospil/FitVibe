# US-2.2-AC02: Exercise Search Filtering

---

**AC ID**: US-2.2-AC02  
**Story ID**: [US-2.2](../d.User_stories/US-2.2-exercise-search.md)  
**Status**: Verified  
**Priority**: Medium  
**Test Method**: E2E  
**Created**: 2025-01-21  
**Updated**: 2026-12-30  
**Completed**: 2025-12-14

---

## Criterion

Exercise search supports filtering by category (type_code), muscle_group, equipment, and tags; filters can be combined.

> **To change:** US-2.11-AC03 replaces these filters once built ([ADR-085](../../2.Technical_Design_Document/2.f.Architectural_Decision_Documentation/ADR-085-what-an-exercise-is.md)). It describes the app until then.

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

Verified on 2026-12-28 against [CI run 52375236235](https://github.com/Konstantinospil/FitVibe/actions/runs/52375236235) (pull request #809 at `e010cd43`, every blocking job green), with the tests named above.

## Related Artifacts

- **Story**: [US-2.2](../d.User_stories/US-2.2-exercise-search.md)
- **Epic**: [E2](../b.Epics/E2-exercise-library.md)
- **Requirement**: [FR-010](../a.Requirements/FR-010-exercise-library.md)
- **PRD Reference**: PRD §Exercise Library
- **TDD Reference**: TDD §Exercise Library

---

**Last Updated**: 2026-12-30
