# US-4.3-AC03: Server-Side Conflict Validation

---

**AC ID**: US-4.3-AC03  
**Story ID**: [US-4.3](../d.User_stories/US-4.3-drag-and-drop-scheduling.md)  
**Status**: Verified  
**Priority**: Medium  
**Test Method**: API negative  
**Created**: 2025-01-21  
**Updated**: 2025-01-21

---

## Criterion

Server re-validates session overlaps; rejects with 422 and returns conflicting session IDs in error response.

**SMART Criteria Checklist**:

- **Specific**: Clear server validation and error response requirements
- **Measurable**: Server validates, returns 422, includes conflicting session IDs
- **Achievable**: Standard server-side validation approach
- **Relevant**: Data integrity and security
- **Time-bound**: N/A

## Test Method

API negative tests verify server-side conflict validation and error responses.

## Evidence Required

- `tests/backend/integration/session-scheduling.integration.test.ts`: "refuses a move into another session's time and names the blocking session"; "refuses a move that would swallow a shorter session"

## Verification

Verified on 2026-12-28 against [CI run 52328258659](https://github.com/Konstantinospil/FitVibe/actions/runs/52328258659) (pull request #809 at `d22f8cbd`, all jobs green), with the tests named above.

## Related Artifacts

- **Story**: [US-4.3](../d.User_stories/US-4.3-drag-and-drop-scheduling.md)
- **Epic**: [E4](../b.Epics/E4-planner-completion.md)
- **Requirement**: [FR-004](../a.Requirements/FR-004-planner.md)
- **PRD Reference**: PRD §Planner
- **TDD Reference**: TDD §Planner

---

**Last Updated**: 2026-12-28
