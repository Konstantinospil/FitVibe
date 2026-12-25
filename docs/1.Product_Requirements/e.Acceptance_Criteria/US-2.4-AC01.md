# US-2.4-AC01: Admin Creates Global Exercises

---

**AC ID**: US-2.4-AC01  
**Story ID**: [US-2.4](../d.User_stories/US-2.4-global-exercises.md)  
**Status**: Done  
**Priority**: Medium  
**Test Method**: Integration + E2E  
**Created**: 2025-01-21  
**Updated**: 2026-12-24  
**Completed**: 2025-12-14

---

## Criterion

Administrators create global exercises (`owner_id = null`) in the backoffice under Exercises, through `POST /api/v1/exercises`. Every athlete can find and use them. The name must be unique among active global exercises (`409`). A superadmin has the same rights.

**SMART Criteria Checklist**:

- **Specific**: Clear admin capability and global exercise definition
- **Measurable**: Global exercises accessible to all users
- **Achievable**: Standard admin pattern
- **Relevant**: Provides curated exercise library
- **Time-bound**: N/A

## Test Method

Integration tests verify admin operations and E2E tests verify access.

## Evidence Required

- `tests/backend/integration/global-exercises.integration.test.ts`
- `tests/backoffice/e2e/global-exercises.spec.cjs`

## Verification

- [x] Criterion is specific and measurable
- [x] Test method is appropriate
- [x] Evidence requirements are clear

## Related Artifacts

- **Story**: [US-2.4](../d.User_stories/US-2.4-global-exercises.md)
- **Epic**: [E2](../b.Epics/E2-exercise-library.md)
- **Requirement**: [FR-010](../a.Requirements/FR-010-exercise-library.md)
- **PRD Reference**: PRD §Exercise Library
- **TDD Reference**: TDD §Exercise Library

---

**Last Updated**: 2026-12-24  
**Verified By**: Development Team  
**Verified Date**: 2025-12-14
