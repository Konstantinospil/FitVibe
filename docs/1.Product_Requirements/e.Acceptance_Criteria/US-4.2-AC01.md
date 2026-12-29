# US-4.2-AC01: Plan Activation

---

**AC ID**: US-4.2-AC01  
**Story ID**: [US-4.2](../d.User_stories/US-4.2-plan-activation-progress.md)  
**Status**: Verified  
**Priority**: Medium  
**Test Method**: Integration  
**Created**: 2025-01-21  
**Updated**: 2025-01-21

---

## Criterion

Users can activate a plan via POST /api/v1/plans/:id/activate; activation generates scheduled sessions based on plan template and recurrence rules.

**SMART Criteria Checklist**:

- **Specific**: Clear API endpoint and activation behavior
- **Measurable**: Sessions generated and verified
- **Achievable**: Standard activation pattern
- **Relevant**: Core functionality for plan usage
- **Time-bound**: N/A

## Test Method

Integration tests verify activation endpoint and session generation.

## Evidence Required

- `tests/backend/integration/plan-activation.integration.test.ts`: "creates a full recurring plan without losing prescribed sets"
- `tests/frontend/e2e/planner-workflow.spec.cjs`: "create, guard a stale edit, activate, follow in the calendar and archive a plan"

## Verification

Verified on 2026-12-28 against [CI run 52328258659](https://github.com/Konstantinospil/FitVibe/actions/runs/52328258659) (pull request #809 at `d22f8cbd`, all jobs green), with the tests named above.

## Related Artifacts

- **Story**: [US-4.2](../d.User_stories/US-4.2-plan-activation-progress.md)
- **Epic**: [E4](../b.Epics/E4-planner-completion.md)
- **Requirement**: [FR-004](../a.Requirements/FR-004-planner.md)
- **PRD Reference**: PRD §Planner
- **TDD Reference**: TDD §Planner

---

**Last Updated**: 2026-12-28
