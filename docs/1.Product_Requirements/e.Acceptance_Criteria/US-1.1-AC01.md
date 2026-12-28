# US-1.1-AC01: Profile Editing API

---

**AC ID**: US-1.1-AC01  
**Story ID**: [US-1.1](../d.User_stories/US-1.1-profile-editing.md)  
**Status**: Verified  
**Priority**: Medium  
**Test Method**: Integration + E2E  
**Created**: 2025-01-21  
**Updated**: 2025-12-14  
**Completed**: 2025-12-14

---

## Criterion

Users can edit alias, weight, fitness level, and training frequency via API endpoint PATCH /api/v1/users/me within ≤500ms response time.

**SMART Criteria Checklist**:

- **Specific**: Clear API endpoint and editable fields
- **Measurable**: Response time ≤500ms
- **Achievable**: Realistic performance target
- **Relevant**: Core functionality for profile management
- **Time-bound**: Response time constraint specified

## Test Method

Integration tests verify API functionality and E2E tests verify complete workflow.

## Evidence Required

- `tests/backend/integration/profile-editing.integration.test.ts`: "should respond within 500ms"; "should update multiple profile fields at once"
- `tests/frontend/e2e/smoke.spec.cjs`: "[E2E-SMOKE-013] athlete saves complete editable profile across navigation"

## Verification

Verified on 2026-12-28 against [CI run 52328258659](https://github.com/Konstantinospil/FitVibe/actions/runs/52328258659) (pull request #809 at `d22f8cbd`, all jobs green), with the tests named above.

## Related Artifacts

- **Story**: [US-1.1](../d.User_stories/US-1.1-profile-editing.md)
- **Epic**: [E1](../b.Epics/E1-profile-and-settings.md)
- **Requirement**: [FR-009](../a.Requirements/FR-009-profile-and-settings.md)
- **PRD Reference**: PRD §Profile & Settings
- **TDD Reference**: TDD §Profile & Settings

---

**Last Updated**: 2026-12-28
