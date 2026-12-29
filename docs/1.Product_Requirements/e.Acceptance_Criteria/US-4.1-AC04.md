# US-4.1-AC04: Plan Concurrency Control

---

**AC ID**: US-4.1-AC04  
**Story ID**: [US-4.1](../d.User_stories/US-4.1-plan-crud.md)  
**Status**: Verified  
**Priority**: Medium  
**Test Method**: Integration  
**Created**: 2025-01-21  
**Updated**: 2025-01-21

---

## Criterion

Plan concurrency: last-writer-wins with ETag support; stale ETag returns 412 Precondition Failed with conflict banner.

**SMART Criteria Checklist**:

- **Specific**: Clear concurrency mechanism (ETag) and error response
- **Measurable**: 412 status code returned for stale ETag
- **Achievable**: Standard HTTP ETag pattern
- **Relevant**: Prevents data loss from concurrent edits
- **Time-bound**: N/A

## Test Method

Integration tests verify ETag headers and concurrency conflict handling.

## Evidence Required

- `tests/backend/integration/plan-crud.integration.test.ts`: "AC04: a stale ETag is refused with 412; the current one and no ETag both save"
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
