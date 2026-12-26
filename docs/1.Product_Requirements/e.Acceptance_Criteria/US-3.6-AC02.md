# US-3.6-AC02: Attribution Preservation

---

**AC ID**: US-3.6-AC02  
**Story ID**: [US-3.6](../d.User_stories/US-3.6-session-cloning.md)  
**Status**: Verified  
**Priority**: Medium  
**Test Method**: Integration + E2E  
**Created**: 2025-01-21  
**Updated**: 2026-12-26

---

## Criterion

Cloned sessions preserve attribution: source_session_id or metadata field contains original session ID and creator info; attribution visible in UI.

**SMART Criteria Checklist**:

- **Specific**: Clear attribution mechanism and visibility requirement
- **Measurable**: Attribution stored and visible in UI
- **Achievable**: Standard attribution pattern
- **Relevant**: Credits original creators
- **Time-bound**: N/A

## Test Method

Integration tests verify attribution storage and E2E tests verify UI display.

## Evidence Required

- Attribution verification
- UI screenshots showing attribution

## Verification

Verified on 2026-12-26 against [CI run 52013575847](https://github.com/Konstantinospil/FitVibe/actions/runs/52013575847) (pull request #803 at `068e75f`, all jobs green).

- `tests/backend/integration/feed-sharing-flow.integration.test.ts`: the copy stores its source
- `tests/frontend/e2e/community.spec.cjs`: the copy names its source

## Related Artifacts

- **Story**: [US-3.6](../d.User_stories/US-3.6-session-cloning.md)
- **Epic**: [E3](../b.Epics/E3-sharing-and-community.md)
- **Requirement**: [FR-011](../a.Requirements/FR-011-sharing-and-community.md)
- **PRD Reference**: PRD §Sharing & Community
- **TDD Reference**: TDD §Sharing & Community

---

**Last Updated**: 2026-12-26
