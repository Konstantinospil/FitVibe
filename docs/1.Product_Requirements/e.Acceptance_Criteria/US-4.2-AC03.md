# US-4.2-AC03: Plan Duration Validation

---

**AC ID**: US-4.2-AC03  
**Story ID**: [US-4.2](../d.User_stories/US-4.2-plan-activation-progress.md)  
**Status**: Verified  
**Priority**: Medium  
**Test Method**: Unit + API negative  
**Created**: 2025-01-21  
**Updated**: 2025-01-21

---

## Criterion

Plan duration validation: duration_weeks ∈ [1..52]; target_frequency ∈ [1..7] sessions per week; invalid values rejected with 422.

**SMART Criteria Checklist**:

- **Specific**: Clear validation rules and error response
- **Measurable**: 422 status code for invalid values
- **Achievable**: Standard validation pattern
- **Relevant**: Prevents invalid plan configurations
- **Time-bound**: N/A

## Test Method

Unit tests for validation logic and API negative tests for error responses.

## Evidence Required

- `tests/backend/integration/plan-activation.integration.test.ts`: "validates duration/frequency with 422"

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
