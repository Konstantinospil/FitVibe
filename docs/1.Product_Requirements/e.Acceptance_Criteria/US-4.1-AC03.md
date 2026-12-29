# US-4.1-AC03: Plan Deletion (Soft-Delete)

---

**AC ID**: US-4.1-AC03  
**Story ID**: [US-4.1](../d.User_stories/US-4.1-plan-crud.md)  
**Status**: Verified  
**Priority**: Medium  
**Test Method**: Integration  
**Created**: 2025-01-21  
**Updated**: 2025-01-21

---

## Criterion

Users can delete plans via DELETE /api/v1/plans/:id; deletion is soft-delete (archived_at set); associated sessions are not deleted.

**SMART Criteria Checklist**:

- **Specific**: Clear API endpoint and soft-delete mechanism
- **Measurable**: archived_at timestamp set, sessions preserved
- **Achievable**: Standard soft-delete pattern
- **Relevant**: Preserves data integrity and history
- **Time-bound**: N/A

## Test Method

Integration tests verify deletion functionality and session preservation.

## Evidence Required

- `tests/backend/integration/plan-crud.integration.test.ts`: "AC03: deleting archives the plan and keeps its sessions"
- `tests/frontend/e2e/planner-workflow.spec.cjs`: "create, guard a stale edit, activate, follow in the calendar and archive a plan"

## Verification

Verified on 2026-12-28 against [CI run 52328258659](https://github.com/Konstantinospil/FitVibe/actions/runs/52328258659) (pull request #809 at `d22f8cbd`, all jobs green), with the tests named above.

## Related Artifacts

- **Story**: [US-4.1](../d.User_stories/US-4.1-plan-crud.md)
- **Epic**: [E4](../b.Epics/E4-planner-completion.md)
- **Requirement**: [FR-004](../a.Requirements/FR-004-planner.md)
- **PRD Reference**: PRD §Planner
- **TDD Reference**: TDD §Planner

---

**Last Updated**: 2026-12-28
