# US-2.4-AC02: Global Exercise Access Control

---

**AC ID**: US-2.4-AC02  
**Story ID**: [US-2.4](../d.User_stories/US-2.4-global-exercises.md)  
**Status**: Verified  
**Priority**: Medium  
**Test Method**: Integration + E2E  
**Created**: 2025-01-21  
**Updated**: 2026-12-24  
**Completed**: 2025-12-14

---

## Criterion

Administrators edit and archive global exercises in the backoffice; other users get `403` on create, update and archive of a global exercise. An archived exercise leaves every athlete's list, and workouts already logged keep its name. Each change is written to the audit log.

**SMART Criteria Checklist**:

- **Specific**: Clear access control rules
- **Measurable**: 403 status code for non-admin attempts
- **Achievable**: Standard access control pattern
- **Relevant**: Prevents unauthorized modifications
- **Time-bound**: N/A

## Test Method

Integration tests verify access control and E2E tests verify UI behavior.

## Evidence Required

- `tests/backend/integration/global-exercises.integration.test.ts`: "edits and archives, and records every change"; "answers 403 when an athlete tries to create, edit or archive one"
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
