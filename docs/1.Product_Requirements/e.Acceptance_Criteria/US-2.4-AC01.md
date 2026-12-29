# US-2.4-AC01: Admin Creates Global Exercises

---

**AC ID**: US-2.4-AC01  
**Story ID**: [US-2.4](../d.User_stories/US-2.4-global-exercises.md)  
**Status**: Verified  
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

- `tests/backend/integration/global-exercises.integration.test.ts`: "creates an exercise every athlete can use, with the values as entered"; "rejects a second global exercise with the same name"; "gives a superadmin the same rights as an admin"
- `tests/backoffice/e2e/global-exercises.spec.cjs`

## Verification

Verified on 2026-12-28 against [CI run 52328258659](https://github.com/Konstantinospil/FitVibe/actions/runs/52328258659) (pull request #809 at `d22f8cbd`, all jobs green), with the tests named above.

## Related Artifacts

- **Story**: [US-2.4](../d.User_stories/US-2.4-global-exercises.md)
- **Epic**: [E2](../b.Epics/E2-exercise-library.md)
- **Requirement**: [FR-010](../a.Requirements/FR-010-exercise-library.md)
- **PRD Reference**: PRD §Exercise Library
- **TDD Reference**: TDD §Exercise Library

---

**Last Updated**: 2026-12-28
